/**
 * Extracted page text kept per document, so repeated searches do not read every page again. An
 * entry is used only while the page's /Contents and /Resources (the entries and the objects they
 * resolve to) are the ones it was read from; a page changed through the document API (redaction,
 * drawing, replaced contents) is read again. Changes made inside an existing resource dictionary
 * are not seen: call {@link clearTextCache} after editing one in place. The cache is a least
 * recently used list bounded by pages and by glyphs.
 */
import type { PdfDocument } from '../document';
import { PdfArray, type PdfObject } from '../objects';
import type { PdfPage } from '../page';
import { extractText } from './extract';
import type { PageText } from '../types/content-text.types';
import type { DocumentCache, TextCacheLimits } from '../types/content-text-cache.types';

const limits: TextCacheLimits = { pages: 10_000, glyphs: 2_000_000 };
const caches = new WeakMap<PdfDocument, DocumentCache>();

/** Sets the cache bounds (for documents read from now on and on the next store). */
export function setTextCacheLimits(next: Partial<TextCacheLimits>): void {
  if (next.pages !== undefined) limits.pages = Math.max(0, Math.floor(next.pages));
  if (next.glyphs !== undefined) limits.glyphs = Math.max(0, Math.floor(next.glyphs));
}

export function getTextCacheLimits(): TextCacheLimits {
  return { ...limits };
}

/** Forgets the cached text of one page, or of the whole document. */
export function clearTextCache(doc: PdfDocument, page?: PdfPage): void {
  const cache = caches.get(doc);
  if (!cache) return;
  if (!page) {
    caches.delete(doc);
    return;
  }
  const entry = cache.entries.get(page);
  if (entry) {
    cache.entries.delete(page);
    cache.glyphs -= entry.glyphs;
  }
}

/** What the page's text depends on: objects (compared by identity), crop box and rotation. */
function keyOf(page: PdfPage): unknown[] {
  const key: (PdfObject | number | undefined)[] = [];
  for (const name of ['Contents', 'Resources']) {
    const raw = page.node.get(name);
    const resolved = page.context.lookup(raw);
    key.push(raw, resolved);
    if (resolved instanceof PdfArray)
      for (const item of resolved.asArray()) key.push(page.context.lookup(item));
  }
  const box = page.getCropBox();
  key.push(page.resources(), box.x, box.y, box.width, box.height, page.getRotation().angle);
  return key;
}

const sameKey = (a: readonly unknown[], b: readonly unknown[]) =>
  a.length === b.length && a.every((value, i) => value === b[i]);

/** The text of a page, from the cache when the page has not changed since it was read. */
export function cachedPageText(doc: PdfDocument, page: PdfPage): PageText {
  page.flushDrawing();
  let cache = caches.get(doc);
  if (!cache) caches.set(doc, (cache = { entries: new Map(), glyphs: 0 }));
  const key = keyOf(page);
  const hit = cache.entries.get(page);
  if (hit) {
    cache.entries.delete(page);
    if (sameKey(hit.key, key)) {
      cache.entries.set(page, hit);
      return hit.text;
    }
    cache.glyphs -= hit.glyphs;
  }
  const text = extractText(page);
  const glyphs = text.items.reduce((n, item) => n + item.text.length, 0);
  if (limits.pages > 0 && glyphs <= limits.glyphs) {
    cache.entries.set(page, { text, key, glyphs });
    cache.glyphs += glyphs;
    for (const [oldest, entry] of cache.entries) {
      if (cache.entries.size <= limits.pages && cache.glyphs <= limits.glyphs) break;
      cache.entries.delete(oldest);
      cache.glyphs -= entry.glyphs;
    }
  }
  return text;
}

/** Pages currently cached for a document (for tests and diagnostics). */
export function cachedPageCount(doc: PdfDocument): number {
  return caches.get(doc)?.entries.size ?? 0;
}
