/** Finds pages whose text is identical in both versions but that changed position. */
import type { DocumentTokens, MovedPage } from '../types/compare.types';
import { diffSequences, Interner } from './myers';

const SEPARATOR = '\u0001';
const EMPTY_PAGE = -1;

/** A 32-bit FNV-1a hash of a string, as eight hex digits. */
export function hashText(text: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < text.length; i++) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

/** The normalised text of a page, the value its identity is judged on. */
export function pageTextKey(doc: DocumentTokens, pageIndex: number): string {
  let key = '';
  for (let i = doc.pageStarts[pageIndex]; i < doc.pageStarts[pageIndex + 1]; i++) {
    key += doc.tokens[i].key + SEPARATOR;
  }
  return key;
}

/** A short hash of each page's normalised text (for display, caching and quick equality hints). */
export function pageHashes(doc: DocumentTokens): string[] {
  return Array.from({ length: doc.pageCount }, (_, pageIndex) =>
    hashText(pageTextKey(doc, pageIndex))
  );
}

function pageIds(doc: DocumentTokens, interner: Interner): Int32Array {
  const ids = new Int32Array(doc.pageCount);
  for (let pageIndex = 0; pageIndex < doc.pageCount; pageIndex++) {
    const key = pageTextKey(doc, pageIndex);
    ids[pageIndex] = key ? interner.id(key) : EMPTY_PAGE;
  }
  return ids;
}

/**
 * Pages present in both versions with the same text but outside the common page order. Pages are
 * identified by their full normalised text (interned), so a hash collision cannot pair two
 * different pages; blank pages are never reported.
 */
export function findMovedPages(before: DocumentTokens, after: DocumentTokens): MovedPage[] {
  const interner = new Interner();
  const a = pageIds(before, interner);
  const b = pageIds(after, interner);
  const { matches } = diffSequences(a, b);
  const keptA = new Uint8Array(a.length);
  const keptB = new Uint8Array(b.length);
  for (const run of matches) {
    keptA.fill(1, run.aStart, run.aStart + run.length);
    keptB.fill(1, run.bStart, run.bStart + run.length);
  }
  const loose = new Map<number, number[]>();
  for (let i = 0; i < a.length; i++) {
    if (keptA[i] || a[i] === EMPTY_PAGE) continue;
    const list = loose.get(a[i]);
    if (list) list.push(i);
    else loose.set(a[i], [i]);
  }
  const moved: MovedPage[] = [];
  for (let j = 0; j < b.length; j++) {
    if (keptB[j] || b[j] === EMPTY_PAGE) continue;
    const from = loose.get(b[j])?.shift();
    if (from !== undefined) moved.push({ fromPageIndex: from, toPageIndex: j });
  }
  return moved;
}
