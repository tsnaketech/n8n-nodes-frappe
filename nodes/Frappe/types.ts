import type { FieldType } from 'n8n-workflow';

/**
 * Shape of one entry of `DocType.fields`, as returned by
 * `GET /api/resource/DocType/{doctype}`. Only the keys the node reads are declared; Frappe
 * ships some forty more.
 */
export interface FrappeDocField {
	fieldname?: string;
	fieldtype?: string;
	label?: string;
	options?: string;
	reqd?: number;
	read_only?: number;
	hidden?: number;
	is_virtual?: number;
	default?: string;
}

/** The subset of the DocType document the node reads. */
export interface FrappeDocTypeMeta {
	name?: string;
	autoname?: string;
	is_submittable?: number;
	istable?: number;
	fields?: FrappeDocField[];
}

/**
 * Fieldtypes that draw the form rather than hold a value. They have no `fieldname` worth
 * mapping, and letting them through would fill the resource mapper with empty rows.
 */
export const LAYOUT_FIELDTYPES = new Set([
	'Button',
	'Column Break',
	'Fold',
	'Heading',
	'HTML',
	'Image',
	'Section Break',
	'Tab Break',
]);

/** Frappe fieldtypes holding a day with no time attached. */
export const DATE_FIELDTYPES = new Set(['Date']);

/** Frappe fieldtypes holding a day and a time. */
export const DATETIME_FIELDTYPES = new Set(['Datetime']);

/** Frappe fieldtypes holding a wall-clock time with no day attached. */
export const TIME_FIELDTYPES = new Set(['Time']);

/**
 * Frappe fieldtype to n8n `FieldType`.
 *
 * `Duration` maps to `string` and not to `number` even though Frappe stores seconds: the
 * Desk widget writes an integer, but the field is routinely fed `"2h 30m"` by scripts, and
 * the node has no business rejecting that.
 *
 * `Link` and `Dynamic Link` map to `string` rather than `options`: the target doctype can
 * hold millions of rows, and the resource mapper offers no server-side search.
 */
const FIELDTYPE_MAP: Record<string, FieldType> = {
	Attach: 'string',
	'Attach Image': 'string',
	Autocomplete: 'string',
	Barcode: 'string',
	Check: 'boolean',
	Code: 'string',
	Color: 'string',
	Currency: 'number',
	Data: 'string',
	Date: 'dateTime',
	Datetime: 'dateTime',
	Duration: 'string',
	'Dynamic Link': 'string',
	Float: 'number',
	Geolocation: 'object',
	'HTML Editor': 'string',
	Int: 'number',
	JSON: 'object',
	Link: 'string',
	'Long Text': 'string',
	'Markdown Editor': 'string',
	Password: 'string',
	Percent: 'number',
	Phone: 'string',
	Rating: 'number',
	Select: 'options',
	Signature: 'string',
	'Small Text': 'string',
	Table: 'array',
	'Table MultiSelect': 'array',
	Text: 'string',
	'Text Editor': 'string',
	Time: 'time',
};

/** Maps a Frappe fieldtype to the n8n field type, defaulting to `string`. */
export function toFieldType(fieldtype: string | undefined): FieldType {
	return FIELDTYPE_MAP[fieldtype ?? ''] ?? 'string';
}

/**
 * Splits the newline-separated `options` of a `Select` field into n8n options.
 *
 * Frappe conventionally starts the list with an empty line to make "no value" selectable,
 * which would show up as a blank entry in the dropdown.
 */
export function parseSelectOptions(options: string | undefined): Array<{
	name: string;
	value: string;
}> {
	return (options ?? '')
		.split('\n')
		.map((option) => option.trim())
		.filter((option) => option.length > 0)
		.map((option) => ({ name: option, value: option }));
}
