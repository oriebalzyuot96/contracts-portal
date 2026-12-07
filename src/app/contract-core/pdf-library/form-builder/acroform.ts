/** The document's /AcroForm as the builder needs it: created or merged into, never replaced. */
import type { PdfDocument } from '../document';
import { PdfArray, PdfBool, PdfDict, PdfRef, type PdfObject, type PdfType } from '../objects';
import type { AcroFormHandle } from '../types/form-builder-acroform.types';

function touch(doc: PdfDocument, raw: PdfObject | undefined): void {
  if (raw instanceof PdfRef) doc.context.markDirty(raw.objectNumber);
}

function child<T extends PdfDict | PdfArray>(
  doc: PdfDocument,
  parent: PdfDict,
  key: string,
  type: PdfType<T>,
  make: () => T
): T {
  const raw = parent.get(key);
  const existing = doc.context.lookupMaybe(raw, type);
  if (existing) {
    touch(doc, raw);
    return existing;
  }
  const fresh = make();
  parent.set(key, fresh);
  return fresh;
}

/**
 * Opens the form for adding fields: an existing /AcroForm keeps its fields, /DR entries, /DA and
 * every other key; missing parts (/Fields, /DR, /DR /Font) are added.
 */
export function openAcroForm(doc: PdfDocument): AcroFormHandle {
  const context = doc.context;
  const catalog = doc.catalog;
  const raw = catalog.get('AcroForm');
  let form = context.lookupMaybe(raw, PdfDict);
  if (form) touch(doc, raw);
  else {
    form = context.obj({});
    catalog.set('AcroForm', context.register(form));
  }
  if (!(raw instanceof PdfRef)) touch(doc, context.trailerInfo.Root);
  const fields = child(doc, form, 'Fields', PdfArray, () => new PdfArray(context));
  const resources = child(doc, form, 'DR', PdfDict, () => new PdfDict(context));
  const fonts = child(doc, resources, 'Font', PdfDict, () => new PdfDict(context));
  return { form, fields, fonts, hadFields: fields.size() > 0 };
}

/**
 * Settles /NeedAppearances after a build. Every built field has an appearance stream, so the
 * flag is removed, unless a value could not be drawn (`needed`) or the form already had fields
 * and the flag: their appearances are not ours to vouch for. Returns the flag's final state.
 */
export function settleNeedAppearances(handle: AcroFormHandle, needed: boolean): boolean {
  const { form } = handle;
  const was = form.lookupMaybe('NeedAppearances', PdfBool)?.value ?? false;
  if (needed || (was && handle.hadFields)) {
    form.set('NeedAppearances', PdfBool.True);
    return true;
  }
  form.delete('NeedAppearances');
  return false;
}
