import { deliverBlob } from '../image-tools/file-saver';

/** Downloads `bytes` as a PDF named `fileName`. */
export function deliverFile(bytes: Uint8Array, fileName: string, doc: Document = document): void {
  const name = fileName.toLowerCase().endsWith('.pdf') ? fileName : `${fileName}.pdf`;
  deliverBlob(bytes, name, 'application/pdf', doc);
}

// eslint-disable-next-line no-control-regex
const FILE_SYSTEM_REJECTS = /[\\/:*?"<>|\u0000-\u001f]/g;

function stripUnsafeCharacters(name: string): string {
  return name.replace(FILE_SYSTEM_REJECTS, '');
}

/** A file name for a copy of `name`: its base, a suffix, and the PDF extension. */
export function copyFileName(name: string, suffix: string, fallback = 'document'): string {
  const base = stripUnsafeCharacters(name.replace(/\.pdf$/i, '')).trim() || fallback;
  return `${base}-${suffix}.pdf`;
}

/** `name` without a trailing file extension (a dot and up to five letters or digits). */
export function stripFileExtension(name: string): string {
  return name.replace(/\.[a-z0-9]{1,5}$/i, '').trim();
}
