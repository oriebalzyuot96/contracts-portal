import type { PdfDocument } from '@contract-core/pdf-library';
import type { MetadataEdit } from '../../models/document-properties-metadata-edit.model';
/** Whether there is anything to write. */
export function metadataEditAllowed(edit: MetadataEdit): boolean {
  const { change } = edit;
  return !!change.removeSensitive || Object.values(change).some(value => value !== undefined);
}

export async function applyMetadataEdit(doc: PdfDocument, edit: MetadataEdit): Promise<void> {
  const { applyDocumentProperties } = await import('@contract-core/pdf-library/interactive');
  applyDocumentProperties(doc, edit.change);
}
