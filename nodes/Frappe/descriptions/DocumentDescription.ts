import type { INodeProperties } from 'n8n-workflow';

import { FILTERS_DESCRIPTION, getManyFields } from './CommonDescription';

/**
 * Operations on a document of any doctype.
 *
 * Submit and Cancel are docstatus transitions, not field updates: a submittable document
 * goes 0 (Draft) -> 1 (Submitted) -> 2 (Cancelled), and Frappe refuses to write that column
 * through the REST resource route. They go through `frappe.client.*` instead.
 *
 * The options are written out literally and sorted alphabetically: the n8n ESLint rules read
 * the array statically.
 */
const operations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['document'] } },
	options: [
		{
			name: 'Cancel',
			value: 'cancel',
			description: 'Cancel a submitted document',
			action: 'Cancel a document',
		},
		{
			name: 'Count',
			value: 'count',
			description: 'Count the documents matching filters',
			action: 'Count documents',
		},
		{
			name: 'Create',
			value: 'create',
			description: 'Create a document',
			action: 'Create a document',
		},
		{
			name: 'Delete',
			value: 'delete',
			description: 'Delete a document',
			action: 'Delete a document',
		},
		{
			name: 'Get',
			value: 'get',
			description: 'Get a document',
			action: 'Get a document',
		},
		{
			name: 'Get Many',
			value: 'getAll',
			description: 'Get many documents',
			action: 'Get many documents',
		},
		{
			name: 'Get Value',
			value: 'getValue',
			description: 'Get given fields of the first document matching filters',
			action: 'Get a document value',
		},
		{
			name: 'Rename',
			value: 'rename',
			description: 'Rename a document, changing its primary key',
			action: 'Rename a document',
		},
		{
			name: 'Submit',
			value: 'submit',
			description: 'Submit a draft document',
			action: 'Submit a document',
		},
		{
			name: 'Update',
			value: 'update',
			description: 'Update a document',
			action: 'Update a document',
		},
	],
	default: 'get',
};

/**
 * Fields to write, built from the doctype definition.
 *
 * `loadOptionsDependsOn` on `docType.value` is what reloads the form when the doctype
 * changes; without it the mapper keeps the previous doctype's fields.
 *
 * `mode: 'add'` shows no matching column: Frappe's primary key is always `name`, and the
 * operations that need it ask for it separately.
 */
const createFields: INodeProperties = {
	displayName: 'Fields',
	name: 'fields',
	type: 'resourceMapper',
	default: { mappingMode: 'defineBelow', value: null },
	noDataExpression: true,
	required: true,
	displayOptions: { show: { resource: ['document'], operation: ['create'] } },
	typeOptions: {
		loadOptionsDependsOn: ['docType.value'],
		resourceMapper: {
			resourceMapperMethod: 'getFieldsForCreate',
			mode: 'add',
			fieldWords: { singular: 'field', plural: 'fields' },
			addAllFields: false,
			supportAutoMap: true,
		},
	},
};

/**
 * Fields to change. Nothing is required here, unlike Create: Frappe applies a partial update
 * and validates the result itself.
 */
const updateFields: INodeProperties = {
	displayName: 'Fields',
	name: 'fields',
	type: 'resourceMapper',
	default: { mappingMode: 'defineBelow', value: null },
	noDataExpression: true,
	required: true,
	displayOptions: { show: { resource: ['document'], operation: ['update'] } },
	typeOptions: {
		loadOptionsDependsOn: ['docType.value'],
		resourceMapper: {
			resourceMapperMethod: 'getFieldsForUpdate',
			mode: 'add',
			fieldWords: { singular: 'field', plural: 'fields' },
			addAllFields: false,
			supportAutoMap: true,
		},
	},
};

const renameFields: INodeProperties[] = [
	{
		displayName: 'New Name',
		name: 'newName',
		type: 'string',
		default: '',
		required: true,
		displayOptions: { show: { resource: ['document'], operation: ['rename'] } },
		description: 'New primary key for the document',
	},
	{
		displayName: 'Merge',
		name: 'merge',
		type: 'boolean',
		default: false,
		displayOptions: { show: { resource: ['document'], operation: ['rename'] } },
		description:
			'Whether to merge into an existing document when the new name is already taken. The source document is deleted and its links are repointed, which cannot be undone.',
	},
];

const countFields: INodeProperties[] = [
	{
		displayName: 'Filters (JSON)',
		name: 'filters',
		type: 'json',
		default: '',
		placeholder: '{"status": "Open"}',
		displayOptions: { show: { resource: ['document'], operation: ['count'] } },
		description: FILTERS_DESCRIPTION,
	},
];

const getValueFields: INodeProperties[] = [
	{
		displayName: 'Fields',
		name: 'fieldNames',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'status,owner',
		displayOptions: { show: { resource: ['document'], operation: ['getValue'] } },
		description: 'Comma-separated list of fields to read. A JSON array is accepted too.',
	},
	{
		displayName: 'Filters (JSON)',
		name: 'filters',
		type: 'json',
		default: '',
		placeholder: '{"status": "Open"}',
		displayOptions: { show: { resource: ['document'], operation: ['getValue'] } },
		description: FILTERS_DESCRIPTION,
	},
];

export const documentDescription: INodeProperties[] = [
	operations,
	createFields,
	updateFields,
	...renameFields,
	...countFields,
	...getValueFields,
	...getManyFields,
];
