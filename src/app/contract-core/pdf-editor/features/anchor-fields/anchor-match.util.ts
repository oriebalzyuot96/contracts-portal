import type { PdfSize } from '../../models/geometry-pdf-size.model';
import type { PdfTextItem } from '../../models/detect-pdf-text-item.model';
import { findOccurrences, foldForSearch } from '../text-search/search-fold.util';
import type { AnchorMatch } from '../../types/anchor-fields.types';

const RTL_TEXT = /[֐-ࣿיִ-﷿ﹰ-ﻼ]/;
const SNIPPET_CONTEXT = 18;
const ASCENT = 0.8;

/**
 * Where a phrase occurs on one page, matched the way the search bar matches (Arabic letter forms,
 * diacritics, digits and Latin case folded). A phrase must sit inside one text run; the box is the
 * share of the run's width the phrase covers.
 */
export function findPhraseOnPage(
  items: readonly PdfTextItem[],
  phrase: string,
  page: number,
  size: PdfSize
): AnchorMatch[] {
  const needle = foldForSearch(phrase.trim()).folded;
  if (!needle) return [];
  const found: AnchorMatch[] = [];
  for (const item of items) {
    if (!item.str?.trim()) continue;
    const { folded, map } = foldForSearch(item.str);
    for (const at of findOccurrences(folded, needle, false)) {
      const start = map[at];
      const end = (map[at + needle.length - 1] ?? item.str.length - 1) + 1;
      const length = Math.max(1, item.str.length);
      const rtl = RTL_TEXT.test(item.str.slice(start, end));
      const [, , , , x, baseline] = item.transform;
      const lineHeight = Math.max(item.height, 10);
      const first = rtl ? length - end : start;
      found.push({
        page,
        rtl,
        box: {
          x: x + (item.width * first) / length,
          y: size.height - baseline - lineHeight * ASCENT,
          width: (item.width * (end - start)) / length,
          height: lineHeight,
        },
        snippet: item.str.slice(Math.max(0, start - SNIPPET_CONTEXT), end + SNIPPET_CONTEXT).trim(),
      });
    }
  }
  return found;
}

/** Scans pages in order and stops once `limit` matches were found or `shouldStop` says so. */
export async function scanPages(options: {
  pages: number;
  phrase: string;
  textOf: (page: number) => Promise<readonly PdfTextItem[]>;
  sizeOf: (page: number) => PdfSize | null | Promise<PdfSize | null>;
  limit: number;
  chunk: number;
  shouldStop: () => boolean;
  onMatches: (matches: readonly AnchorMatch[], scanned: number) => void;
  yieldToUi?: () => Promise<void>;
}): Promise<void> {
  const { pages, phrase, textOf, sizeOf, limit, chunk, shouldStop, onMatches } = options;
  const yieldToUi = options.yieldToUi ?? (() => new Promise<void>(resolve => setTimeout(resolve)));
  let total = 0;
  for (let from = 0; from < pages && total < limit; from += chunk) {
    const batch: AnchorMatch[] = [];
    for (let page = from; page < Math.min(pages, from + chunk); page++) {
      if (shouldStop()) return;
      const size = await sizeOf(page);
      if (!size) continue;
      batch.push(...findPhraseOnPage(await textOf(page), phrase, page, size));
    }
    total += batch.length;
    onMatches(batch.slice(0, Math.max(0, limit - (total - batch.length))), Math.min(pages, from + chunk));
    await yieldToUi();
    if (shouldStop()) return;
  }
}
