import type {
	IExecuteFunctions,
	ILoadOptionsFunctions,
	ResourceMapperField,
	ResourceMapperFields,
} from 'n8n-workflow';

import { frappeApiRequest } from '../GenericFunctions';
import type { FrappeDocTypeMeta } from '../types';
import { LAYOUT_FIELDTYPES, parseSelectOptions, toFieldType } from '../types';

/**
 * Reads the doctype definition, which is itself a document of the `DocType` doctype.
 *
 * Called from the resource mapper at design time, and from `execute` at run time — hence the
 * union on `this`. The run-time call is what tells Date apart from Datetime, a distinction
 * the mapper's own schema loses: both become the single n8n `dateTime` type.
 */
export async function loadDoctypeMeta(
	this: IExecuteFunctions | ILoadOptionsFunctions,
	docType: string,
): Promise<FrappeDocTypeMeta> {
	return await frappeApiRequest.call<
		IExecuteFunctions | ILoadOptionsFunctions,
		Parameters<typeof frappeApiRequest>,
		Promise<FrappeDocTypeMeta>
	>(this, 'GET', `/api/resource/DocType/${encodeURIComponent(docType)}`);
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
