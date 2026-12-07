import type { PdfDocument } from '@contract-core/pdf-library/document';
import { FieldType as AcroFieldType } from '@contract-core/pdf-library/enums/interactive-field-type.enum';
import type { PdfField } from '@contract-core/pdf-library/interactive/fields/field';
import { PdfArray, PdfDict, PdfHexString, PdfString } from '@contract-core/pdf-library/objects';
import { looksLikeDate } from './form-import-map.util';
import { FormImportFileError } from '../../enums/form-import-file-error.enum';
import type { AcroWidget, FormFieldScan, FormFileRead } from '../../types/form-import.types';

const KEY_SAMPLE = 65_536;

async function openDocument(bytes: Uint8Array): Promise<PdfDocument | null> {
  const { PdfDocument } = await import('@contract-core/pdf-library');
  try {
    return await PdfDocument.load(bytes, { updateMetadata: false });
  } catch {
    return null;
  }
}

/** A cheap identity for the file: its size and a hash of its start and end. */
export function documentKey(bytes: Uint8Array): string {
  let hash = 0x811c9dc5;
  const mix = (from: number, to: number) => {
    for (let i = from; i < to; i++) hash = Math.imul(hash ^ bytes[i], 0x01000193) >>> 0;
  };
  mix(0, Math.min(bytes.length, KEY_SAMPLE));
  mix(Math.max(KEY_SAMPLE, bytes.length - KEY_SAMPLE), bytes.length);
  return `${bytes.length}:${hash.toString(16)}`;
}

/** The file's permanent identifier (the first part of its /ID), which saving keeps. */
function permanentId(doc: PdfDocument): string | null {
  const id = doc.context.lookup(doc.context.trailerInfo.ID);
  const first = id instanceof PdfArray ? id.lookup(0) : undefined;
  if (!(first instanceof PdfString || first instanceof PdfHexString) || !first.bytes.length)
    return null;
  return `id:${Array.from(first.bytes, byte => byte.toString(16).padStart(2, '0')).join('')}`;
}

/** A date format script (AFDate_…) on the field's format or keystroke action. */
function hasDateFormat(field: PdfField): boolean {
  const actions = field.inherited('AA');
  if (!(actions instanceof PdfDict)) return false;
  return ['F', 'K'].some(key => /AFDate_/.test(actions.lookup(key)?.toString() ?? ''));
}

/**
 * The open file's own form fields, one entry per visible widget, placed as the page is shown
 * (crop box and rotation applied). Push buttons are kept here and left out by the mapping.
 * Signed signature fields are not offered: the signature belongs to the file.
 */
export async function readFormWidgets(bytes: Uint8Array): Promise<FormFieldScan | null> {
  const doc = await openDocument(bytes);
  return doc ? scanDocument(doc, bytes) : null;
}

/**
 * Another PDF's form fields, read only for them: null scan when it has no form, or why it could
 * not be read (password-protected, not a PDF, damaged).
 */
export async function readOtherFormWidgets(bytes: Uint8Array): Promise<FormFileRead> {
  const { PdfDocument } = await import('@contract-core/pdf-library');
  const { PdfEncryptedError } = await import('@contract-core/pdf-library/errors');
  let doc: PdfDocument;
  try {
    doc = await PdfDocument.load(bytes, { updateMetadata: false });
  } catch (error) {
    const locked = error instanceof PdfEncryptedError;
    return { scan: null, error: locked ? FormImportFileError.Encrypted : FormImportFileError.Invalid };
  }
  if (doc.isLocked) return { scan: null, error: FormImportFileError.Encrypted };
  try {
    return { scan: await scanDocument(doc, bytes), error: null };
  } catch {
    return { scan: null, error: FormImportFileError.Invalid };
  }
}

async function scanDocument(doc: PdfDocument, bytes: Uint8Array): Promise<FormFieldScan | null> {
  const { PdfForm, PdfSignatureField } = await import('@contract-core/pdf-library/interactive');
  const { pageFrame, pdfRectToView, viewSize } = await import(
    '@contract-core/pdf-library/form-builder/geometry'
  );
  const form = PdfForm.of(doc);
  if (!form.acroForm()) return null;
  const widgets: AcroWidget[] = [];
  let signed = false;
  for (const field of form.getFields()) {
    if (field instanceof PdfSignatureField && field.isSigned()) {
      signed = true;
      continue;
    }
    const label = (field.alternateName ?? field.partialName ?? '').trim();
    const dateLike =
      field.type === AcroFieldType.Text &&
      (looksLikeDate(field.name, label) || hasDateFormat(field));
    for (const widget of field.widgets) {
      const page = widget.pageIndex;
      const rect = widget.rect;
      if (widget.hidden || page === undefined || !rect || rect.width <= 0 || rect.height <= 0)
        continue;
      widgets.push({
        page,
        kind: field.type,
        name: field.name,
        label,
        rect: pdfRectToView(pageFrame(doc.getPage(page)), rect),
        dateLike,
      });
    }
  }
  const pageSizes = doc.getPages().map(page => viewSize(pageFrame(page)));
  return { key: permanentId(doc) ?? documentKey(bytes), widgets, signed, pageSizes };
}

/**
 * The file without its own form fields (their widgets and the form itself), for when the
 * editor's fields take their place. Null when the file has a signed signature (its form is left
 * alone), has no form, or cannot be rewritten.
 */
export async function removeFormFields(bytes: Uint8Array): Promise<Uint8Array | null> {
  const doc = await openDocument(bytes);
  if (!doc) return null;
  const { PdfForm, PdfSignatureField } = await import('@contract-core/pdf-library/interactive');
  const form = PdfForm.of(doc);
  if (!form.acroForm()) return null;
  const fields = form.getFields();
  if (fields.some(field => field instanceof PdfSignatureField && field.isSigned())) return null;
  for (const field of fields) form.removeField(field);
  doc.catalog.delete('AcroForm');
  try {
    return await doc.save();
  } catch {
    return null;
  }
}
