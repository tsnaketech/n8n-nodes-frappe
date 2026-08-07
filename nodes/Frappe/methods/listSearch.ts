import type { IDataObject, ILoadOptionsFunctions, INodeListSearchResult } from 'n8n-workflow';

import { frappeApiRequest } from '../GenericFunctions';

/** Doctypes fetched per call. The resource locator asks for more through its pagination token. */
const SEARCH_PAGE_SIZE = 50;

/** Escapes the LIKE wildcards Frappe forwards to SQL, so a literal `%` searches for `%`. */
function escapeLike(value: string): string {
	return value.replace(/[\\%_]/g, (character) => `\\${character}`);
}

/**
 * Lists the doctypes of the site, filtered server-side.
 *
 * A plain dropdown is not an option here: a stock Frappe site with the usual applications
 * installed carries some 750 non-child doctypes, and an ERPNext site more still. Frappe does
 * the filtering, the node only pages through the answer.
 *
 * `istable = 0` leaves out child tables: they exist only inside their parent document and
 * `/api/resource/<child doctype>` refuses to serve them.
 */
export async function searchDoctypes(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	const filters: unknown[] = [['istable', '=', 0]];
	if (filter) filters.push(['name', 'like', `%${escapeLike(filter)}%`]);

	const start = Number(paginationToken ?? 0);

	const doctypes = await frappeApiRequest.call<
		ILoadOptionsFunctions,
		Parameters<typeof frappeApiRequest>,
		Promise<IDataObject[]>
	>(
		this,
		'GET',
		'/api/resource/DocType',
		{},
		{
			fields: ['name', 'module'],
			filters,
			order_by: 'name asc',
			limit_start: start,
			limit_page_length: SEARCH_PAGE_SIZE,
		},
	);

	return {
		results: doctypes.map((doctype) => ({
			name: doctype.name as string,
			value: doctype.name as string,
			description: (doctype.module as string) ?? undefined,
		})),
		// A short page is the last one; returning no token stops the locator from asking again.
		paginationToken:
			doctypes.length === SEARCH_PAGE_SIZE ? String(start + SEARCH_PAGE_SIZE) : undefined,
	};
}

/**
 * Lists the documents of the doctype currently selected, filtered on their `name`.
 *
 * `name` is Frappe's primary key. On an autonamed doctype it is a series such as
 * `HR-EMP-00001`; on a `field:`-named one it is the value of that field, which makes this
 * search useful as-is.
 */
export async function searchDocuments(
	this: ILoadOptionsFunctions,
	filter?: string,
	paginationToken?: string,
): Promise<INodeListSearchResult> {
	const docType = this.getNodeParameter('docType', undefined, {
		extractValue: true,
	}) as string;

	if (!docType) return { results: [] };

	const qs: IDataObject = {
		fields: ['name'],
		order_by: 'modified desc',
		limit_start: Number(paginationToken ?? 0),
		limit_page_length: SEARCH_PAGE_SIZE,
	};
	if (filter) qs.filters = [['name', 'like', `%${escapeLike(filter)}%`]];

	const documents = await frappeApiRequest.call<
		ILoadOptionsFunctions,
		Parameters<typeof frappeApiRequest>,
		Promise<IDataObject[]>
	>(this, 'GET', `/api/resource/${encodeURIComponent(docType)}`, {}, qs);

	const start = Number(qs.limit_start);

	return {
		results: documents.map((document) => ({
			name: document.name as string,
			value: document.name as string,
		})),
		paginationToken:
			documents.length === SEARCH_PAGE_SIZE ? String(start + SEARCH_PAGE_SIZE) : undefined,
	};
}
