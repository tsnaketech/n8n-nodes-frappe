import type {
	IExecuteFunctions,
	ILoadOptionsFunctions,
	ResourceMapperField,
	ResourceMapperFields,
} from 'n8n-workflow';

import { frappeApiRequest } from '../GenericFunctions';
import type { FrappeDocField, FrappeDocTypeMeta } from '../types';
import { LAYOUT_FIELDTYPES, parseSelectOptions, toFieldType } from '../types';

/** Columns of `Custom Field` that map onto `FrappeDocField`, plus its placement anchor. */
const CUSTOM_FIELD_COLUMNS = [
	'fieldname',
	'fieldtype',
	'label',
	'options',
	'reqd',
	'read_only',
	'hidden',
	'is_virtual',
	'default',
	'insert_after',
];

/**
 * Fields an app or an administrator added to a doctype after the fact.
 *
 * They are **not** in `DocType.fields`: Frappe keeps them as `Custom Field` documents and
 * merges them only when it builds the in-process metadata. Reading the doctype over REST
 * therefore returns an incomplete schema — on a stock Frappe HR site, `Employee.grade`,
 * `employment_type` and `default_shift` are all custom fields and would be missing.
 *
 * That mattered twice: the resource mapper offered no way to write them, and
 * `normalizeDates` could not see a custom Date field, so its value went out as raw ISO 8601
 * with an offset instead of the naive form Frappe stores.
 *
 * Returns an empty list rather than failing when `Custom Field` cannot be read: it needs its
 * own permission, and losing the customisations is better than losing the doctype.
 */
async function loadCustomFields(
	this: IExecuteFunctions | ILoadOptionsFunctions,
	docType: string,
): Promise<FrappeDocField[]> {
	try {
		const rows = await frappeApiRequest.call<
			IExecuteFunctions | ILoadOptionsFunctions,
			Parameters<typeof frappeApiRequest>,
			Promise<FrappeDocField[]>
		>(
			this,
			'GET',
			'/api/resource/Custom Field',
			{},
			{
				filters: [['dt', '=', docType]],
				fields: CUSTOM_FIELD_COLUMNS,
				limit_page_length: 0,
			},
		);

		return Array.isArray(rows) ? rows : [];
	} catch {
		return [];
	}
}

/**
 * Splices custom fields into the standard ones, honouring their `insert_after` anchor.
 *
 * Order is not cosmetic here: it is what the mapper lists, and a doctype like `Employee`
 * carries over a hundred fields. Placing them the way the Desk form does keeps a custom
 * field next to the standard one it belongs with. An anchor that names an unknown field —
 * or another custom field not yet placed — falls back to the end, which is also what Frappe
 * does.
 */
function mergeCustomFields(standard: FrappeDocField[], custom: FrappeDocField[]): FrappeDocField[] {
	const merged = [...standard];

	// Several passes: an anchor may itself be a custom field placed later in the list. Bounded
	// by the number of fields left, so a cycle between two anchors ends in appending them.
	let pending = custom.filter((field) => field.fieldname);
	while (pending.length > 0) {
		const deferred: FrappeDocField[] = [];

		for (const field of pending) {
			const anchor = (field as { insert_after?: string }).insert_after;
			const at = anchor === undefined ? -1 : merged.findIndex((f) => f.fieldname === anchor);
			if (at === -1 && anchor !== undefined && pending.length > 1) {
				deferred.push(field);
				continue;
			}
			merged.splice(at === -1 ? merged.length : at + 1, 0, field);
		}

		if (deferred.length === pending.length) {
			// No progress: every remaining anchor is unresolvable. Append and stop.
			merged.push(...deferred);
			break;
		}

		pending = deferred;
	}

	return merged;
}

/**
 * Reads the doctype definition, which is itself a document of the `DocType` doctype, and
 * completes it with the custom fields Frappe stores separately.
 *
 * Called from the resource mapper at design time, and from `execute` at run time — hence the
 * union on `this`. The run-time call is what tells Date apart from Datetime, a distinction
 * the mapper's own schema loses: both become the single n8n `dateTime` type.
 */
export async function loadDoctypeMeta(
	this: IExecuteFunctions | ILoadOptionsFunctions,
	docType: string,
): Promise<FrappeDocTypeMeta> {
	const meta = await frappeApiRequest.call<
		IExecuteFunctions | ILoadOptionsFunctions,
		Parameters<typeof frappeApiRequest>,
		Promise<FrappeDocTypeMeta>
	>(this, 'GET', `/api/resource/DocType/${encodeURIComponent(docType)}`);

	const custom = await loadCustomFields.call(this, docType);
	if (custom.length === 0) return meta;

	return { ...meta, fields: mergeCustomFields(meta.fields ?? [], custom) };
}

/**
 * Turns `DocType.fields` into the mapper's field list.
 *
 * `required` is dropped on update: a partial update must not force the user to resend every
 * mandatory field of the document, and Frappe validates what is missing on its own side
 * anyway.
 */
async function loadFields(
	this: ILoadOptionsFunctions,
	enforceRequired: boolean,
): Promise<ResourceMapperFields> {
	const docType = this.getNodeParameter('docType', undefined, {
		extractValue: true,
	}) as string;

	if (!docType) return { fields: [] };

	const meta = await loadDoctypeMeta.call(this, docType);

	const fields: ResourceMapperField[] = [];

	// A doctype whose autoname is `Prompt` has no naming rule: the caller supplies the
	// primary key. Frappe answers a bare "Name is required" otherwise, without saying where.
	if (enforceRequired && meta.autoname === 'Prompt') {
		fields.push({
			id: 'name',
			displayName: 'Name (ID)',
			required: true,
			defaultMatch: false,
			canBeUsedToMatch: false,
			display: true,
			type: 'string',
		});
	}

	for (const field of meta.fields ?? []) {
		if (!field.fieldname) continue;
		if (LAYOUT_FIELDTYPES.has(field.fieldtype ?? '')) continue;
		// Read-only fields are computed by the controller, hidden ones are internal
		// bookkeeping, and virtual ones have no column to write to.
		if (field.read_only === 1 || field.hidden === 1 || field.is_virtual === 1) continue;

		const type = toFieldType(field.fieldtype);

		fields.push({
			id: field.fieldname,
			displayName: field.label ?? field.fieldname,
			required: enforceRequired && field.reqd === 1,
			defaultMatch: false,
			canBeUsedToMatch: false,
			display: true,
			type,
			options: type === 'options' ? parseSelectOptions(field.options) : undefined,
		});
	}

	return { fields };
}

/** Mapper fields for Create: the doctype's mandatory fields are marked required. */
export async function getFieldsForCreate(
	this: ILoadOptionsFunctions,
): Promise<ResourceMapperFields> {
	return await loadFields.call(this, true);
}

/** Mapper fields for Update: nothing is required, only what the user fills is sent. */
export async function getFieldsForUpdate(
	this: ILoadOptionsFunctions,
): Promise<ResourceMapperFields> {
	return await loadFields.call(this, false);
}
