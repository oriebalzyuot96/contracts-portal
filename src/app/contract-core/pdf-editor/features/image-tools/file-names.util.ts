import { sanitizeFileName, uniqueNames } from '@contract-core/pdf-library/split';
import type { NameContext } from '../../types/image-tools.types';
import { DEFAULT_SPLIT_PATTERN } from '../../constants/image-tools.constants';
/** A document's name without its extension, safe as part of a file name. */
export function baseName(fileName: string): string {
  return sanitizeFileName(fileName.replace(/\.pdf$/i, ''), 'document');
}

/** A number with leading zeros for as many digits as `total` has, so names sort in page order. */
export function padded(n: number, total: number): string {
  return String(n).padStart(String(Math.max(1, total)).length, '0');
}

/**
 * A file name from a pattern: `{name}` is the document's name, `{n}` the file's number (padded),
 * `{from}` and `{to}` its first and last page. Anything else in braces is kept as typed.
 */
export function applyNamePattern(pattern: string, context: NameContext): string {
  const text = (pattern.trim() || DEFAULT_SPLIT_PATTERN)
    .replace(/\{name\}/gi, context.name)
    .replace(/\{n\}/gi, padded(context.n, context.total))
    .replace(/\{from\}/gi, String(context.firstPage))
    .replace(/\{to\}/gi, String(context.lastPage));
  return sanitizeFileName(text.replace(/\.pdf$/i, ''), `${context.name}-${context.n}`);
}

/** Unique `.pdf` file names for parts, in order. */
export function splitFileNames(
  pattern: string,
  documentName: string,
  parts: readonly { firstPage: number; lastPage: number }[]
): string[] {
  const name = baseName(documentName);
  const names = parts.map((part, index) =>
    applyNamePattern(pattern, {
      name,
      n: index + 1,
      total: parts.length,
      firstPage: part.firstPage,
      lastPage: part.lastPage,
    })
  );
  return uniqueNames(names).map(unique => `${unique}.pdf`);
}

/** `name-page-007.png` for each page number (1-based). */
export function pageImageNames(
  documentName: string,
  pageNumbers: readonly number[],
  total: number,
  extension: string
): string[] {
  const name = baseName(documentName);
  return pageNumbers.map(page => `${name}-page-${padded(page, total)}.${extension}`);
}

/** `name-page-3-image-2.jpg`: the first page that draws the picture and its number on the list. */
export function embeddedImageNames(
  documentName: string,
  pictures: readonly { page: number; extension: string }[]
): string[] {
  const name = baseName(documentName);
  const total = pictures.length;
  return pictures.map(
    (picture, index) =>
      `${name}-page-${picture.page}-image-${padded(index + 1, total)}.${picture.extension}`
  );
}

/** The ZIP archive's name for a document and what is in it. */
export function zipFileName(documentName: string, suffix: string): string {
  return `${baseName(documentName)}-${suffix}.zip`;
}
