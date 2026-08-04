import type { INodeProperties } from 'n8n-workflow';

/** Operations that address one existing document, and therefore need its ID. */
const SINGLE_DOCUMENT_OPERATIONS = [
	'cancel',
	'callOnDocument',
	'delete',
	'get',
	'rename',
	'submit',
	'update',
];

/**
 * Doctype the operation applies to.
 *
 * A resource locator rather than a dropdown: a Frappe site with the usual applications
 * installed carries hundreds of doctypes, so the list is searched on the server. The
 * expression mode is what makes the node usable in a loop over doctype names.
 *
 * Shared by both resources — Call On Document targets a document too. Only Method > Call
 * hides it, since a whitelisted method is not attached to a doctype.
 */
export const docTypeField: INodeProperties = {
	displayName: 'DocType',
	name: 'docType',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	required: true,
	description: 'Frappe doctype to work with, for example ToDo, Customer or Sales Invoice',
	displayOptions: {
		show: { resource: ['document', 'method'] },
		hide: { operation: ['call'] },
	},
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			typeOptions: {
				searchListMethod: 'searchDoctypes',
				searchable: true,
				searchFilterRequired: false,
			},
		},
		{
			displayName: 'By Name',
			name: 'name',
			type: 'string',
			placeholder: 'Sales Invoice',
			hint: 'The doctype name as Frappe spells it, capitalisation and spaces included',
		},
	],
};

/**
 * Document identifier — Frappe's `name` field, which is the primary key.
 *
 * The list mode sorts by `modified` rather than by name: the documents a workflow acts on
 * are almost always the recent ones, and a series such as `HR-EMP-00042` says nothing on
 * its own.
 */
export const documentIdField: INodeProperties = {
	displayName: 'Document',
	name: 'documentId',
	type: 'resourceLocator',
	default: { mode: 'list', value: '' },
	required: true,
	description: 'Document to act on, identified by its Frappe name',
	displayOptions: {
		show: { resource: ['document', 'method'], operation: SINGLE_DOCUMENT_OPERATIONS },
	},
	modes: [
		{
			displayName: 'From List',
			name: 'list',
			type: 'list',
			typeOptions: {
				searchListMethod: 'searchDocuments',
				searchable: true,
				searchFilterRequired: false,
			},
		},
		{
			displayName: 'By Name',
			name: 'name',
			type: 'string',
			placeholder: 'HR-EMP-00001',
		},
	],
};

/**
 * Filters in Frappe format, reused by Get Many, Count and Get Value.
 *
 * Frappe accepts both an object and a list of triplets; the list form is the only one that
 * can express an operator other than equality.
 */
export const FILTERS_DESCRIPTION =
	'Filters in Frappe format: an object {"status": "Open"} or an array [["field","operator","value"]], for example [["creation",">=","2026-01-01"]]';

/**
 * Pagination and read options for Get Many.
 *
 * `returnAll` walks `limit_start` page by page; otherwise `limit` is sent as-is in
 * `limit_page_length`.
 */
export const getManyFields: INodeProperties[] = [
	{
		displayName: 'Return All',
		name: 'returnAll',
		type: 'boolean',
		default: false,
		displayOptions: { show: { resource: ['document'], operation: ['getAll'] } },
		description: 'Whether to return all results or only up to a given limit',
	},
	{
		displayName: 'Limit',
		name: 'limit',
		type: 'number',
		default: 50,
		typeOptions: { minValue: 1 },
		displayOptions: {
			show: { resource: ['document'], operation: ['getAll'], returnAll: [false] },
		},
		description: 'Max number of results to return',
	},
	{
		displayName: 'Options',
		name: 'options',
		type: 'collection',
		placeholder: 'Add option',
		default: {},
		displayOptions: { show: { resource: ['document'], operation: ['getAll'] } },
		options: [
			{
				displayName: 'Fields',
				name: 'fields',
				type: 'string',
				default: '',
				placeholder: 'name,status,owner',
				description:
					'Comma-separated list of fields to return. A JSON array is accepted too, and the node asks for every field when this is left empty.',
			},
			{
				displayName: 'Filters (JSON)',
				name: 'filters',
				type: 'json',
				default: '',
				placeholder: '{"status": "Open"}',
				description: FILTERS_DESCRIPTION,
			},
			{
				displayName: 'Offset',
				name: 'offset',
				type: 'number',
				default: 0,
				typeOptions: { minValue: 0 },
				description:
					'Number of records to skip (limit_start). Ignored when Return All is enabled.',
			},
			{
				displayName: 'Or Filters (JSON)',
				name: 'orFilters',
				type: 'json',
				default: '',
				placeholder: '[["status","=","Open"],["status","=","Overdue"]]',
				description: 'Filters combined with OR, same format as Filters',
			},
			{
				displayName: 'Parent',
				name: 'parent',
				type: 'string',
				default: '',
				placeholder: 'Sales Invoice',
				description:
					'Parent doctype, required to read a child table. Frappe refuses to serve child rows without it.',
			},
			{
				displayName: 'Sort Field',
				name: 'sortField',
				type: 'string',
				default: 'modified',
				description: 'Field to sort on (order_by)',
			},
			{
				displayName: 'Sort Order',
				name: 'sortOrder',
				type: 'options',
				options: [
					{ name: 'Ascending', value: 'asc' },
					{ name: 'Descending', value: 'desc' },
				],
				default: 'desc',
				description: 'Sort direction',
			},
		],
	},
];
