import type { INodeProperties } from 'n8n-workflow';

/**
 * Escape hatch for everything the REST resource route cannot express.
 *
 * Frappe exposes two very different things under the same word "method". `Call` reaches a
 * module-level function decorated `@frappe.whitelist()`, addressed by its dotted path.
 * `Call On Document` reaches a *controller* method of an existing document, which runs with
 * that document as `self`.
 */
const operations: INodeProperties = {
	displayName: 'Operation',
	name: 'operation',
	type: 'options',
	noDataExpression: true,
	displayOptions: { show: { resource: ['method'] } },
	options: [
		{
			name: 'Call',
			value: 'call',
			description: 'Call a whitelisted method by its dotted path',
			action: 'Call a whitelisted method',
		},
		{
			name: 'Call On Document',
			value: 'callOnDocument',
			description: 'Run a controller method on an existing document',
			action: 'Call a method on a document',
		},
	],
	default: 'call',
};

const methodFields: INodeProperties[] = [
	{
		displayName: 'Method',
		name: 'method',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'frappe.client.get_list',
		displayOptions: { show: { resource: ['method'], operation: ['call'] } },
		description:
			'Dotted path of the method, as it appears in the Frappe source. It has to carry the @frappe.whitelist() decorator, otherwise the site answers 403.',
	},
	{
		displayName: 'HTTP Method',
		name: 'httpMethod',
		type: 'options',
		options: [
			{ name: 'DELETE', value: 'DELETE' },
			{ name: 'GET', value: 'GET' },
			{ name: 'POST', value: 'POST' },
			{ name: 'PUT', value: 'PUT' },
		],
		default: 'POST',
		displayOptions: { show: { resource: ['method'], operation: ['call'] } },
		description:
			'Verb to call the method with. A plain @frappe.whitelist() accepts all four, but methods=["GET"] refuses anything else.',
	},
	{
		displayName: 'Method',
		name: 'docMethod',
		type: 'string',
		default: '',
		required: true,
		placeholder: 'submit',
		displayOptions: { show: { resource: ['method'], operation: ['callOnDocument'] } },
		description:
			'Name of the controller method, without a dotted path. It has to be whitelisted on the document class.',
	},
	{
		displayName: 'Arguments (JSON)',
		name: 'args',
		type: 'json',
		default: '',
		placeholder: '{"doctype": "ToDo", "limit_page_length": 5}',
		displayOptions: { show: { resource: ['method'] } },
		description:
			'Arguments passed to the method, as a JSON object. Frappe spreads them as keyword arguments, so an unexpected key makes the call fail with a 417.',
	},
];

export const methodDescription: INodeProperties[] = [operations, ...methodFields];
