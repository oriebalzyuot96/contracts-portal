import { OcrSourceKind } from '../enums/ocr-source.enum';

/** How a file is read: a PDF as scanned pages, a picture as a picture file; null for anything else. */
export function ocrSourceOf(file: Blob & { readonly name?: string }): OcrSourceKind | null {
  if (file.type === 'application/pdf' || /\.pdf$/i.test(file.name ?? '')) return OcrSourceKind.Pdf;
  if (file.type.startsWith('image/')) return OcrSourceKind.Image;
  return null;
}

/**
 * The first file in a drop or a paste that can be read: from the file list, or from the items when
 * the list is empty (a picture copied from a page arrives only as an item). Null when there is none.
 */
export function readableTransferFile(data: DataTransfer | null | undefined): File | null {
  if (!data) return null;
  const files = Array.from(data.files ?? []);
  const fromItems = Array.from(data.items ?? [])
    .filter(item => item.kind === 'file')
    .map(item => item.getAsFile())
    .filter((file): file is File => file !== null);
  return [...files, ...fromItems].find(file => ocrSourceOf(file) !== null) ?? null;
}

/** Every picture file in a drop or a paste, in the order given: several scans dropped together are read as the pages of one text. */
export function transferPictures(data: DataTransfer | null | undefined): File[] {
  if (!data) return [];
  return Array.from(data.files ?? []).filter(file => ocrSourceOf(file) === OcrSourceKind.Image);
}

/**
 * The first picture on the system clipboard, as a file with the given name. Resolves to null when the
 * clipboard holds no picture; rejects when the browser refuses to read it (no permission, no support).
 */
export async function clipboardPicture(name: string): Promise<File | null> {
  const items = await navigator.clipboard.read();
  for (const item of items) {
    const type = item.types.find(entry => entry.startsWith('image/'));
    if (type) {
      const blob = await item.getType(type);
      return new File([blob], `${name}.${type.slice('image/'.length).split('+')[0]}`, { type });
    }
  }
  return null;
}
