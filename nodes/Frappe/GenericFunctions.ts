import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	IHttpRequestOptions,
	ILoadOptionsFunctions,
	JsonObject,
} from 'n8n-workflow';
import { NodeApiError } from 'n8n-workflow';

/**
 * Transport layer shared by every Frappe node.
 *
 * The shared part — `normalizeSiteUrl`, `parseFrappeError`, `serializeQuery`,
 * `frappeApiRequest` and `frappeApiRequestAllItems` — is identical in the seven packages of
 * the family, each carrying its own copy: an import never crosses an npm package boundary.
 * A fix there concerns all seven. See docs/CREDENTIALS.md, which tables what each copy adds
 * on top of it.
 *
 * Three helpers are appended below, so the shared part stays a verbatim copy:
 * `frappeMethodRequest`, `frappeMethodCall` (caller-chosen HTTP verb) and
 * `frappeRunDocMethod`, taken as-is from the Helpdesk package and therefore on the
 * `/api/resource/…` route.
 */

const CREDENTIALS_NAME = 'frappeApi';

/** Records requested per page when auto-paginating. */
const AUTO_PAGE_SIZE = 100;

/** Safety net: beyond this, pagination is assumed not to converge. */
const MAX_AUTO_PAGES = 1000;

/**
 * Frappe application paths mounted as single-page apps. They are not part of the API —
 * `/api/...` always lives at the site root. Stripping them lets a user paste the URL their
 * browser displays (e.g. https://site/desk/hrms) instead of the bare site root.
 *
 * Leaving the path in place does not fail loudly: Frappe serves the SPA's `index.html` with
 * **HTTP 200** for `/crm/api/method/...`, so the node would parse HTML as a document.
 *
 * Mirror of the list in this package's `credentials/FrappeApi.credentials.ts`, which cannot
 * import this file: a credential is loaded without the node. There the list becomes a regex
 * alternation — change both together, in all seven packages.
 *
 * `desk` is the Frappe v16 mount for the Desk, which lived at `app` up to v15. Both are
 * listed so the same credential works against either major version. Since v16 the Desk URL
 * also carries the workspace — `/desk/hrms` for Frappe HR — hence the truncation below.
 * `hrms` comes before `hr` on purpose: the alternation is ordered, and `/hrms` must not be
 * matched as `/hr` followed by a stray `ms`.
 */
const SPA_MOUNT_PATHS = [
	'desk',
	'app',
	'crm',
	'helpdesk',
	'hrms',
	'hr',
	'roster',
	'lms',
	'insights',
	'builder',
];

/** Matches the first mount segment of a path, capturing everything before it. */
const SPA_MOUNT_PATTERN = new RegExp(`^(.*?)/(?:${SPA_MOUNT_PATHS.join('|')})(?:/|$)`, 'i');

/**
 * Normalizes the site URL entered in the credential: drops the trailing slash and, from the
 * first SPA mount onwards, the application path.
 *
 * Truncating instead of stripping a single trailing segment is what makes v16 URLs work:
 * the browser shows `https://site/desk/hrms`, and a document sits even deeper at
 * `https://site/desk/employee/HR-EMP-00001`. Only the path is inspected, never the host, so
 * a site served from `https://app.example.com` keeps its hostname.
 */
export function normalizeSiteUrl(siteUrl: string): string {
	const trimmed = (siteUrl ?? '').trim().replace(/\/+$/, '');

	const schemeEnd = trimmed.indexOf('://');
	const pathStart = trimmed.indexOf('/', schemeEnd === -1 ? 0 : schemeEnd + 3);
	if (pathStart === -1) return trimmed;

	const root = trimmed.slice(0, pathStart);
	const path = trimmed.slice(pathStart);
	const match = SPA_MOUNT_PATTERN.exec(path);

	// No mount matched: the path is kept, since the site may genuinely live under one.
	return `${root}${match ? match[1] : path}`.replace(/\/+$/, '');
}

/** Strips HTML tags and decodes the most common entities. */
function stripHtml(value: string): string {
	return value
		.replace(/<br\s*\/?>/gi, '\n')
		.replace(/<\/(p|div|li|h\d)>/gi, '\n')
		.replace(/<[^>]*>/g, '')
		.replace(/&nbsp;/gi, ' ')
		.replace(/&amp;/gi, '&')
		.replace(/&lt;/gi, '<')
		.replace(/&gt;/gi, '>')
		.replace(/&quot;/gi, '"')
		.replace(/&#39;/gi, "'")
		.replace(/[ \t]+/g, ' ')
		.replace(/\n{3,}/g, '\n\n')
		.trim();
}

/**
 * Extracts the messages from `_server_messages`, which Frappe encodes as JSON **inside**
 * JSON: a string holding an array of strings, each of which is itself a JSON object
 * `{"message": "...", "title": "..."}`.
 */
function parseServerMessages(raw: unknown): string[] {
	if (typeof raw !== 'string' || raw.length === 0) return [];

	let entries: unknown;
	try {
		entries = JSON.parse(raw);
	} catch {
		return [stripHtml(raw)];
	}

	if (!Array.isArray(entries)) return [];

	const messages: string[] = [];
	for (const entry of entries) {
		if (typeof entry !== 'string') continue;

		let message = entry;
		try {
			const parsed = JSON.parse(entry) as unknown;
			if (typeof parsed === 'string') {
				message = parsed;
			} else if (parsed !== null && typeof parsed === 'object') {
				const candidate = (parsed as IDataObject).message;
				if (typeof candidate === 'string') message = candidate;
			}
		} catch {
			// The entry was not nested JSON: keep it as-is.
		}

		const cleaned = stripHtml(message);
		if (cleaned.length > 0) messages.push(cleaned);
	}

	return messages;
}

/**
 * Strips the Python exception class prefix:
 * `frappe.exceptions.ValidationError: Status required` -> `Status required`.
 */
function cleanException(exception: string): string {
	const match = /^([A-Za-z_][\w.]*Error|[A-Za-z_][\w.]*Exception):\s*([\s\S]+)$/.exec(
		exception.trim(),
	);
	return stripHtml(match ? match[2] : exception);
}

/**
 * Builds a readable message from the error body Frappe returns, rather than settling for
 * the bare HTTP status code.
 */
export function parseFrappeError(body: unknown, statusCode: number): string {
	if (typeof body === 'string') {
		const cleaned = stripHtml(body);
		// A full HTML error page teaches the user nothing useful.
		if (cleaned.length > 0 && cleaned.length < 500) return cleaned;
		return `The Frappe request failed (HTTP ${statusCode})`;
	}

	if (body !== null && typeof body === 'object') {
		const payload = body as IDataObject;

		const serverMessages = parseServerMessages(payload._server_messages);
		if (serverMessages.length > 0) return serverMessages.join(' | ');

		if (typeof payload.exception === 'string' && payload.exception.length > 0) {
			return cleanException(payload.exception);
		}

		if (typeof payload.message === 'string' && payload.message.length > 0) {
			return stripHtml(payload.message);
		}

		if (typeof payload.exc_type === 'string' && payload.exc_type.length > 0) {
			return payload.exc_type;
		}
	}

	return `The Frappe request failed (HTTP ${statusCode})`;
}

/** Serializes the structured values (filters, fields, or_filters) Frappe expects as JSON. */
export function serializeQuery(qs: IDataObject): IDataObject {
	const serialized: IDataObject = {};

	for (const [key, value] of Object.entries(qs)) {
		if (value === undefined || value === null || value === '') continue;
		serialized[key] =
			typeof value === 'object' ? JSON.stringify(value) : (value as IDataObject[string]);
	}

	return serialized;
}

/**
 * Performs an authenticated request against the Frappe REST API and returns the contents
 * of the `{ "data": ... }` envelope.
 */
export async function frappeApiRequest<T = IDataObject>(
	this: IExecuteFunctions | ILoadOptionsFunctions,
	method: IHttpRequestMethods,
	endpoint: string,
	body: IDataObject = {},
	qs: IDataObject = {},
	itemIndex = 0,
): Promise<T> {
	const credentials = await this.getCredentials(CREDENTIALS_NAME);
	const baseURL = normalizeSiteUrl(credentials.siteUrl as string);

	const options: IHttpRequestOptions = {
		method,
		baseURL,
		url: endpoint,
		headers: { Accept: 'application/json' },
		json: true,
		// We inspect the body ourselves to build the Frappe error message.
		returnFullResponse: true,
		ignoreHttpStatusErrors: true,
	};

	const serializedQs = serializeQuery(qs);
	if (Object.keys(serializedQs).length > 0) options.qs = serializedQs;
	if (Object.keys(body).length > 0) options.body = body;

	const response = (await this.helpers.httpRequestWithAuthentication.call(
		this,
		CREDENTIALS_NAME,
		options,
	)) as { statusCode: number; body: unknown };

	const statusCode = response.statusCode;

	if (statusCode >= 400) {
		const message = parseFrappeError(response.body, statusCode);
		const errorBody =
			response.body !== null && typeof response.body === 'object'
				? (response.body as JsonObject)
				: ({ body: response.body } as JsonObject);

		throw new NodeApiError(this.getNode(), errorBody, {
			message,
			httpCode: String(statusCode),
			itemIndex,
			description:
				statusCode === 401 || statusCode === 403
					? "Check the credential's API Key/Secret and the permissions its role has on this doctype."
					: undefined,
		});
	}

	const payload = response.body;
	if (payload !== null && typeof payload === 'object' && 'data' in (payload as IDataObject)) {
		return (payload as IDataObject).data as T;
	}

	return payload as T;
}

/**
 * Calls a whitelisted Frappe method under `/api/method/` and unwraps the `{ "message": ... }`
 * envelope those endpoints use — `/api/resource/` answers with `{ "data": ... }` instead.
 *
 * Needed for the operations the REST resource API cannot express, `frappe.client.submit`
 * first among them: submitting a document is a docstatus transition, not a field update.
 */
export async function frappeMethodRequest<T = IDataObject>(
	this: IExecuteFunctions,
	method: string,
	body: IDataObject = {},
	itemIndex = 0,
): Promise<T> {
	const response = await frappeApiRequest.call(
		this,
		'POST',
		`/api/method/${method}`,
		body,
		{},
		itemIndex,
	);

	if (response !== null && typeof response === 'object' && 'message' in response) {
		return (response as IDataObject).message as T;
	}

	return response as T;
}

/**
 * Calls a whitelisted method with a caller-chosen HTTP verb, and unwraps `{ "message": ... }`.
 *
 * `frappeMethodRequest` above always POSTs, which covers the plain `@frappe.whitelist()`
 * decorator — Frappe then allows GET, POST, PUT and DELETE alike. A method declared
 * `@frappe.whitelist(methods=["GET"])` refuses anything else, though, and the generic node
 * lets the user call arbitrary methods, so the verb has to be theirs to pick.
 *
 * The parameters travel in the query string on GET and HEAD, which carry no body, and in the
 * JSON body otherwise. Frappe rebuilds `form_dict` from either.
 */
export async function frappeMethodCall<T = IDataObject>(
	this: IExecuteFunctions,
	httpMethod: IHttpRequestMethods,
	method: string,
	params: IDataObject = {},
	itemIndex = 0,
): Promise<T> {
	const hasBody = httpMethod !== 'GET' && httpMethod !== 'HEAD';

	const response = await frappeApiRequest.call(
		this,
		httpMethod,
		`/api/method/${method}`,
		hasBody ? params : {},
		hasBody ? {} : params,
		itemIndex,
	);

	if (response !== null && typeof response === 'object' && 'message' in response) {
		return (response as IDataObject).message as T;
	}

	return response as T;
}

/**
 * Runs a whitelisted *controller* method on an existing document.
 *
 * Frappe mounts this on the REST v1 resource route itself — `frappe/api/v1.py` declares
 * `Rule("/resource/<doctype>/<path:name>/", methods=["POST", "QUERY"], endpoint=execute_doc_method)`.
 * The handler reads the method name from `form_dict`, pops it, then spreads whatever is
 * left as keyword arguments:
 *
 * ```python
 * method = method or frappe.form_dict.pop("run_method")
 * ...
 * return doc.run_method(method, **frappe.form_dict)
 * ```
 *
 * `run_method` therefore has to travel **in the JSON body**, next to the method arguments —
 * not in the query string. Frappe rebuilds `form_dict` from the request body when there is
 * one, and the query-string parameters are lost in the process. Verified against Frappe
 * 15.116: `?run_method=…` alone works, but as soon as a JSON body accompanies it the site
 * answers `KeyError: 'run_method'`. Since every interesting method takes arguments, the
 * query-string form is broken in practice.
 *
 * Consequence for callers: `args` must carry the method's parameters and nothing else. Any
 * stray key becomes an unexpected keyword argument, and Frappe answers 417.
 *
 * `POST /api/method/frappe.handler.run_doc_method` with `{ dt, dn, method, args }` is a
 * genuine alternative. Name it by its full dotted path: the bare `run_doc_method` resolves
 * too, but through a shorthand that `frappe/handler.py` warns about on every call and drops
 * in v17. It carries no `@frappe.whitelist()` decorator, which makes it look
 * unreachable, but `frappe/handler.py` exempts it by name:
 *
 * ```python
 * if method != run_doc_method:
 * 	is_whitelisted(method)
 * 	is_valid_http_method(method)
 * ```
 *
 * Present on the `version-15`, `version-16` and `develop` branches. It differs from the
 * route used here on two points: it loads the document with `check_permission=True`, so it
 * only needs **read** access where this one calls `doc.check_permission("write")`, and it
 * parses `args` as JSON instead of flattening it into `form_dict`, so numbers stay numbers.
 *
 * The resource route is kept here because it is the one already verified against a live
 * site, and because the stricter permission is the safer default for a node that will be
 * pointed at arbitrary methods.
 */
export async function frappeRunDocMethod<T = IDataObject>(
	this: IExecuteFunctions,
	doctype: string,
	documentName: string,
	method: string,
	args: IDataObject = {},
	itemIndex = 0,
): Promise<T> {
	return await frappeApiRequest.call<
		IExecuteFunctions,
		[IHttpRequestMethods, string, IDataObject, IDataObject, number],
		Promise<T>
	>(
		this,
		'POST',
		`/api/resource/${encodeURIComponent(doctype)}/${encodeURIComponent(documentName)}`,
		{ run_method: method, ...args },
		{},
		itemIndex,
	);
}

/**
 * Walks every page of a doctype through `limit_start` / `limit_page_length` and returns
 * all the records.
 */
export async function frappeApiRequestAllItems(
	this: IExecuteFunctions,
	endpoint: string,
	qs: IDataObject = {},
	itemIndex = 0,
): Promise<IDataObject[]> {
	const returnData: IDataObject[] = [];
	let start = Number(qs.limit_start ?? 0);

	for (let page = 0; page < MAX_AUTO_PAGES; page++) {
		const batch = await frappeApiRequest.call<
			IExecuteFunctions,
			[IHttpRequestMethods, string, IDataObject, IDataObject, number],
			Promise<IDataObject[]>
		>(
			this,
			'GET',
			endpoint,
			{},
			{ ...qs, limit_start: start, limit_page_length: AUTO_PAGE_SIZE },
			itemIndex,
		);

		if (!Array.isArray(batch) || batch.length === 0) break;

		returnData.push(...batch);

		// A short page means this was the last one.
		if (batch.length < AUTO_PAGE_SIZE) break;

		start += AUTO_PAGE_SIZE;
	}

	return returnData;
}
