/**
 * One file from chosen pages of a document: the pages are copied with their form fields and
 * annotations (through `copyPages`) into a new document, which carries the source's title.
 */
import { PdfDocument } from '../document';
import { removeSignatureFields } from './remove-signature-fields';

/** The bytes of a PDF holding the pages `indices` (0-based) of `source`, in that order. */
export async function savePagesAsPdf(
  source: PdfDocument,
  indices: readonly number[],
  title?: string
): Promise<Uint8Array> {
  const part = await PdfDocument.create();
  for (const page of await part.copyPages(source, indices)) part.addPage(page);
  removeSignatureFields(part);
  if (title) part.setTitle(title);
  return part.save();
}
