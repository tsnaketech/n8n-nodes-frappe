import type {
	IDataObject,
	IExecuteFunctions,
	IHttpRequestMethods,
	INodeExecutionData,
	INodeType,
	INodeTypeDescription,
	ResourceMapperValue,
} from 'n8n-workflow';
import { NodeApiError, NodeConnectionTypes, NodeOperationError } from 'n8n-workflow';

import {
	docTypeField,
	documentDescription,
	documentIdField,
	methodDescription,
} from './descriptions';
import {
	frappeApiRequest,
	frappeApiRequestAllItems,
	frappeMethodCall,
	frappeMethodRequest,
	frappeRunDocMethod,
} from './GenericFunctions';
import {
	getFieldsForCreate,
	getFieldsForUpdate,
	loadDoctypeMeta,
	searchDocuments,
	searchDoctypes,
} from './methods';
import type { FrappeDocField, FrappeDocTypeMeta } from './types';
import { DATE_FIELDTYPES, DATETIME_FIELDTYPES, TIME_FIELDTYPES } from './types';

/** Date or datetime carrying no timezone: `2026-08-15`, `2026-08-15T17:00:00`. */
const NAIVE_DATE_PATTERN = /^(\d{4}-\d{2}-\d{2})(?:[T ](\d{1,2}):(\d{2})(?::(\d{2}))?)?$/;

/** Bare wall-clock time: `9:00`, `09:00`, `17:30:00`. */
const NAIVE_TIME_PATTERN = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/;

/**
 * Formats an instant as wall-clock time in a given timezone.
 *
 * `toISOString()` would yield UTC, which is wrong here: Frappe stores *naive* dates and
 * times, interpreted in the site's timezone. An appointment at 09:00 in Paris must therefore
 * be sent as `09:00:00`, not `07:00:00`.
 */
function formatInTimeZone(date: Date, timeZone: string, part: 'date' | 'time'): string {
	const parts = new Intl.DateTimeFormat('en-CA', {
		timeZone,
		...(part === 'date'
			? ({ year: 'numeric', month: '2-digit', day: '2-digit' } as const)
			: ({ hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' } as const)),
	}).formatToParts(date);

	const value = (type: string) => parts.find((p) => p.type === type)?.value ?? '00';

	return part === 'date'
		? `${value('year')}-${value('month')}-${value('day')}`
		: `${value('hour')}:${value('minute')}:${value('second')}`;
}

function pad(value: string | undefined, fallback = '00'): string {
	return (value ?? fallback).padStart(2, '0');
}

/**
 * Rewrites one value into the shape Frappe stores for its fieldtype.
 *
 * A value that already carries a timezone (`...Z`, `...+02:00`) is converted to the
 * workflow's timezone. A value that is already naive is passed through untouched — the user
 * entered wall-clock time and reinterpreting it would shift it — after padding a bare `9:00`
 * into the `09:00:00` Frappe expects.
 */
function normalizeTemporal(value: string, fieldtype: string, timeZone: string): string {
	const trimmed = value.trim();
	if (trimmed === '') return value;

	if (TIME_FIELDTYPES.has(fieldtype)) {
		const naive = NAIVE_TIME_PATTERN.exec(trimmed);
		if (naive) return `${pad(naive[1])}:${naive[2]}:${pad(naive[3])}`;

		const naiveDate = NAIVE_DATE_PATTERN.exec(trimmed);
		if (naiveDate) return `${pad(naiveDate[2])}:${pad(naiveDate[3])}:${pad(naiveDate[4])}`;

		const parsed = new Date(trimmed);
		return Number.isNaN(parsed.getTime()) ? value : formatInTimeZone(parsed, timeZone, 'time');
	}

	const naive = NAIVE_DATE_PATTERN.exec(trimmed);
	if (naive) {
		if (DATE_FIELDTYPES.has(fieldtype)) return naive[1];
		return `${naive[1]} ${pad(naive[2])}:${pad(naive[3])}:${pad(naive[4])}`;
	}

	const parsed = new Date(trimmed);
	if (Number.isNaN(parsed.getTime())) return value;

	const date = formatInTimeZone(parsed, timeZone, 'date');
	return DATE_FIELDTYPES.has(fieldtype)
		? date
		: `${date} ${formatInTimeZone(parsed, timeZone, 'time')}`;
}

/**
 * Applies `normalizeTemporal` to the date, datetime and time fields of the body.
 *
 * Driven by the doctype definition rather than by a hard-coded list of field names: the node
 * writes any doctype, so it cannot know in advance which of `due_date`, `posting_date` or
 * `scheduled_time` it will meet.
 */
function normalizeDates(
	body: IDataObject,
	fields: FrappeDocField[],
	timeZone: string,
): IDataObject {
	const temporalTypes = new Map<string, string>();
	for (const field of fields) {
		const fieldtype = field.fieldtype ?? '';
		if (
			field.fieldname &&
			(DATE_FIELDTYPES.has(fieldtype) ||
				DATETIME_FIELDTYPES.has(fieldtype) ||
				TIME_FIELDTYPES.has(fieldtype))
		) {
			temporalTypes.set(field.fieldname, fieldtype);
		}
	}

	if (temporalTypes.size === 0) return body;

	const normalized: IDataObject = {};
	for (const [key, value] of Object.entries(body)) {
		const fieldtype = temporalTypes.get(key);
		normalized[key] =
			fieldtype !== undefined && typeof value === 'string'
				? normalizeTemporal(value, fieldtype, timeZone)
				: value;
	}

	return normalized;
}

/** Reads a `json`-typed parameter, which arrives as a string unless an expression produced it. */
function parseJsonParameter(
	context: IExecuteFunctions,
	value: unknown,
	parameterName: string,
	itemIndex: number,
): IDataObject | unknown[] | undefined {
	if (value === undefined || value === null || value === '') return undefined;
	if (typeof value === 'object') return value as IDataObject | unknown[];
	if (typeof value !== 'string') return undefined;

	try {
		return JSON.parse(value) as IDataObject | unknown[];
	} catch {
		throw new NodeOperationError(
			context.getNode(),
			`The ${parameterName} parameter is not valid JSON: ${value}`,
			{
				itemIndex,
				description:
					'Expected an object {"field": "value"} or an array [["field","operator","value"]].',
			},
		);
	}
}

/** Accepts `name,status` as well as `["name","status"]`. */
function parseFieldList(value: string): string[] {
	const trimmed = value.trim();
	if (trimmed.startsWith('[')) {
		return JSON.parse(trimmed) as string[];
	}
	return trimmed
		.split(',')
		.map((field) => field.trim())
		.filter((field) => field.length > 0);
}

export class Frappe implements INodeType {
	description: INodeTypeDescription = {
		displayName: 'Frappe',
		name: 'frappe',
		icon: { light: 'file:../../icons/frappe.svg', dark: 'file:../../icons/frappe.dark.svg' },
		group: ['transform'],
		version: 1,
		subtitle: '={{$parameter["operation"] + ": " + $parameter["resource"]}}',
		description: 'Read and write any doctype of a Frappe or ERPNext site',
		defaults: {
			name: 'Frappe',
		},
		inputs: [NodeConnectionTypes.Main],
		outputs: [NodeConnectionTypes.Main],
		usableAsTool: true,
		credentials: [
			{
				name: 'frappeApi',
				required: true,
			},
		],
		properties: [
			{
				displayName: 'Resource',
				name: 'resource',
				type: 'options',
				noDataExpression: true,
				options: [
					{ name: 'Document', value: 'document' },
					{ name: 'Method', value: 'method' },
				],
				default: 'document',
			},
			docTypeField,
			...documentDescription,
			...methodDescription,
			documentIdField,
		],
	};

	methods = {
		listSearch: { searchDoctypes, searchDocuments },
		resourceMapping: { getFieldsForCreate, getFieldsForUpdate },
	};

	async execute(this: IExecuteFunctions): Promise<INodeExecutionData[][]> {
		const items = this.getInputData();
		const returnData: INodeExecutionData[] = [];

		const resource = this.getNodeParameter('resource', 0) as string;
		const operation = this.getNodeParameter('operation', 0) as string;
		const timeZone = this.getTimezone();

		// One doctype definition per execution, not per item: a loop over a thousand rows of the
		// same doctype must not fetch the same meta a thousand times. `null` records a failed
		// read, so a missing read permission on DocType is not retried either.
		const metaCache = new Map<string, FrappeDocTypeMeta | null>();
		const readMeta = async (docType: string): Promise<FrappeDocTypeMeta | null> => {
			if (metaCache.has(docType)) return metaCache.get(docType) ?? null;

			let meta: FrappeDocTypeMeta | null = null;
			try {
				meta = await loadDoctypeMeta.call(this, docType);
			} catch {
				// Reading DocType needs its own permission. Losing it costs date normalization and
				// the submittable check, not the operation itself — Frappe validates anyway.
				meta = null;
			}

			metaCache.set(docType, meta);
			return meta;
		};

		for (let i = 0; i < items.length; i++) {
			try {
				// Built inside the loop, on purpose: a body hoisted out of it keeps the previous
				// item's fields and silently writes them again.
				const docType =
					resource === 'method' && operation === 'call'
						? ''
						: (this.getNodeParameter('docType', i, undefined, {
								extractValue: true,
							}) as string);
				const basePath = `/api/resource/${encodeURIComponent(docType)}`;

				if (resource === 'document' && (operation === 'create' || operation === 'update')) {
					const mapper = this.getNodeParameter('fields', i) as ResourceMapperValue;
					const body =
						mapper.mappingMode === 'autoMapInputData'
							? { ...items[i].json }
							: { ...((mapper.value ?? {}) as IDataObject) };

					const meta = await readMeta(docType);
					const normalized = normalizeDates(body, meta?.fields ?? [], timeZone);

					if (operation === 'create') {
						const result = await frappeApiRequest.call(this, 'POST', basePath, normalized, {}, i);
						returnData.push({ json: result as IDataObject, pairedItem: { item: i } });
					} else {
						const documentId = this.getNodeParameter('documentId', i, undefined, {
							extractValue: true,
						}) as string;
						const result = await frappeApiRequest.call(
							this,
							'PUT',
							`${basePath}/${encodeURIComponent(documentId)}`,
							normalized,
							{},
							i,
						);
						returnData.push({ json: result as IDataObject, pairedItem: { item: i } });
					}
				} else if (resource === 'document' && operation === 'get') {
					const documentId = this.getNodeParameter('documentId', i, undefined, {
						extractValue: true,
					}) as string;
					const result = await frappeApiRequest.call(
						this,
						'GET',
						`${basePath}/${encodeURIComponent(documentId)}`,
						{},
						{},
						i,
					);
					returnData.push({ json: result as IDataObject, pairedItem: { item: i } });
				} else if (resource === 'document' && operation === 'delete') {
					const documentId = this.getNodeParameter('documentId', i, undefined, {
						extractValue: true,
					}) as string;
					await frappeApiRequest.call(
						this,
						'DELETE',
						`${basePath}/${encodeURIComponent(documentId)}`,
						{},
						{},
						i,
					);
					// Frappe answers a bare `{"message": "ok"}`; echoing what was deleted is more
					// useful downstream than that.
					returnData.push({
						json: { success: true, doctype: docType, name: documentId },
						pairedItem: { item: i },
					});
				} else if (resource === 'document' && operation === 'submit') {
					const documentId = this.getNodeParameter('documentId', i, undefined, {
						extractValue: true,
					}) as string;

					const meta = await readMeta(docType);
					if (meta !== null && meta.is_submittable !== 1) {
						throw new NodeOperationError(
							this.getNode(),
							`The "${docType}" doctype is not submittable`,
							{
								itemIndex: i,
								description:
									'Submit and Cancel only apply to a doctype whose Is Submittable box is ticked. Use Update instead.',
							},
						);
					}

					// `frappe.client.submit` takes the whole document, not its name: it validates the
					// payload and then flips docstatus to 1 in a single transaction.
					const doc = (await frappeApiRequest.call(
						this,
						'GET',
						`${basePath}/${encodeURIComponent(documentId)}`,
						{},
						{},
						i,
					)) as IDataObject;
					const result = await frappeMethodRequest.call(
						this,
						'frappe.client.submit',
						{ doc },
						i,
					);
					returnData.push({ json: result as IDataObject, pairedItem: { item: i } });
				} else if (resource === 'document' && operation === 'cancel') {
					const documentId = this.getNodeParameter('documentId', i, undefined, {
						extractValue: true,
					}) as string;

					const meta = await readMeta(docType);
					if (meta !== null && meta.is_submittable !== 1) {
						throw new NodeOperationError(
							this.getNode(),
							`The "${docType}" doctype is not submittable`,
							{
								itemIndex: i,
								description:
									'Submit and Cancel only apply to a doctype whose Is Submittable box is ticked. Use Delete instead.',
							},
						);
					}

					const result = await frappeMethodRequest.call(
						this,
						'frappe.client.cancel',
						{ doctype: docType, name: documentId },
						i,
					);
					returnData.push({ json: result as IDataObject, pairedItem: { item: i } });
				} else if (resource === 'document' && operation === 'rename') {
					const documentId = this.getNodeParameter('documentId', i, undefined, {
						extractValue: true,
					}) as string;
					const newName = this.getNodeParameter('newName', i) as string;
					const merge = this.getNodeParameter('merge', i, false) as boolean;

					const result = await frappeMethodRequest.call(
						this,
						'frappe.client.rename_doc',
						{
							doctype: docType,
							old_name: documentId,
							new_name: newName,
							merge: merge ? 1 : 0,
						},
						i,
					);
					returnData.push({
						json: { doctype: docType, name: (result as unknown as string) ?? newName },
						pairedItem: { item: i },
					});
				} else if (resource === 'document' && operation === 'count') {
					const filters = parseJsonParameter(
						this,
						this.getNodeParameter('filters', i, ''),
						'Filters (JSON)',
						i,
					);

					const params: IDataObject = { doctype: docType };
					if (filters !== undefined) params.filters = filters;

					const count = await frappeMethodCall.call<
						IExecuteFunctions,
						Parameters<typeof frappeMethodCall>,
						Promise<number>
					>(this, 'GET', 'frappe.client.get_count', params, i);

					returnData.push({
						json: { doctype: docType, count },
						pairedItem: { item: i },
					});
				} else if (resource === 'document' && operation === 'getValue') {
					const fieldNames = parseFieldList(this.getNodeParameter('fieldNames', i) as string);
					const filters = parseJsonParameter(
						this,
						this.getNodeParameter('filters', i, ''),
						'Filters (JSON)',
						i,
					);

					const params: IDataObject = {
						doctype: docType,
						fieldname: fieldNames,
						as_dict: 1,
					};
					if (filters !== undefined) params.filters = filters;

					const result = await frappeMethodCall.call(
						this,
						'GET',
						'frappe.client.get_value',
						params,
						i,
					);
					// No match is not an error: Frappe answers `{"message": null}`.
					returnData.push({
						json: (result as IDataObject) ?? {},
						pairedItem: { item: i },
					});
				} else if (resource === 'document' && operation === 'getAll') {
					const returnAll = this.getNodeParameter('returnAll', i) as boolean;
					const options = this.getNodeParameter('options', i, {}) as IDataObject;

					const qs: IDataObject = {};

					// Without `fields`, Frappe returns the `name` column only.
					qs.fields =
						typeof options.fields === 'string' && options.fields.trim() !== ''
							? parseFieldList(options.fields)
							: ['*'];

					const filters = parseJsonParameter(this, options.filters, 'Filters (JSON)', i);
					if (filters !== undefined) qs.filters = filters;

					const orFilters = parseJsonParameter(this, options.orFilters, 'Or Filters (JSON)', i);
					if (orFilters !== undefined) qs.or_filters = orFilters;

					if (typeof options.parent === 'string' && options.parent.trim() !== '') {
						qs.parent = options.parent.trim();
					}

					if (typeof options.sortField === 'string' && options.sortField.trim() !== '') {
						const sortOrder = (options.sortOrder as string) ?? 'desc';
						qs.order_by = `${options.sortField.trim()} ${sortOrder}`;
					}

					let records: IDataObject[];
					if (returnAll) {
						records = await frappeApiRequestAllItems.call(this, basePath, qs, i);
					} else {
						qs.limit_page_length = this.getNodeParameter('limit', i) as number;
						qs.limit_start = (options.offset as number) ?? 0;
						records = await frappeApiRequest.call<
							IExecuteFunctions,
							Parameters<typeof frappeApiRequest>,
							Promise<IDataObject[]>
						>(this, 'GET', basePath, {}, qs, i);
					}

					for (const record of records) {
						returnData.push({ json: record, pairedItem: { item: i } });
					}
				} else if (resource === 'method' && operation === 'call') {
					const method = this.getNodeParameter('method', i) as string;
					const httpMethod = this.getNodeParameter('httpMethod', i) as IHttpRequestMethods;
					const args =
						(parseJsonParameter(
							this,
							this.getNodeParameter('args', i, ''),
							'Arguments (JSON)',
							i,
						) as IDataObject) ?? {};

					const result = await frappeMethodCall.call(this, httpMethod, method, args, i);
					for (const entry of toItems(result)) {
						returnData.push({ json: entry, pairedItem: { item: i } });
					}
				} else if (resource === 'method' && operation === 'callOnDocument') {
					const documentId = this.getNodeParameter('documentId', i, undefined, {
						extractValue: true,
					}) as string;
					const method = this.getNodeParameter('docMethod', i) as string;
					const args =
						(parseJsonParameter(
							this,
							this.getNodeParameter('args', i, ''),
							'Arguments (JSON)',
							i,
						) as IDataObject) ?? {};

					const result = await frappeRunDocMethod.call(this, docType, documentId, method, args, i);
					for (const entry of toItems(result)) {
						returnData.push({ json: entry, pairedItem: { item: i } });
					}
				} else {
					throw new NodeOperationError(
						this.getNode(),
						`The "${operation}" operation is not supported on the "${resource}" resource`,
						{ itemIndex: i },
					);
				}
			} catch (error) {
				// frappeApiRequest already throws a NodeApiError carrying the Frappe message;
				// only unexpected errors get wrapped here.
				const nodeError =
					error instanceof NodeApiError || error instanceof NodeOperationError
						? error
						: new NodeOperationError(this.getNode(), error as Error, { itemIndex: i });

				if (this.continueOnFail()) {
					returnData.push({
						json: { error: nodeError.message },
						pairedItem: { item: i },
					});
					continue;
				}
				throw nodeError;
			}
		}

		return [returnData];
	}
}

/**
 * Wraps whatever a whitelisted method returned into n8n items.
 *
 * A method is free to answer a list, a scalar or nothing at all, where the resource routes
 * always answer a document. A scalar is boxed under `result` rather than dropped.
 */
function toItems(result: unknown): IDataObject[] {
	if (result === null || result === undefined) return [{ success: true }];
	if (Array.isArray(result)) {
		return result.map((entry) =>
			entry !== null && typeof entry === 'object' ? (entry as IDataObject) : { result: entry },
		);
	}
	if (typeof result === 'object') return [result as IDataObject];
	return [{ result }];
}
