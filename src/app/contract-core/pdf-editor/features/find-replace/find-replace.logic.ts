import { findOccurrences, foldForSearch } from '../text-search/search-fold.util';
import type { SearchOptions } from '../../types/text-search.types';
import { MIN_SHRINK_RATIO } from '../../constants/find-replace.constants';
import type { TextRange } from '../../models/find-replace-text-range.model';

/**
 * Where `query` occurs in `text`, matched the way the search bar matches (Arabic letter forms,
 * harakat, accents, case, whole words), as ranges of the text as it is written. Marks that follow
 * the last matched letter belong to the match, so replacing it leaves none behind. Matches never
 * overlap.
 */
export function findRanges(text: string, query: string, options: SearchOptions = {}): TextRange[] {
  const needle = foldForSearch(query.trim(), options).folded;
  if (!needle || !text) return [];
  const { folded, map } = foldForSearch(text, options);
  const ranges: TextRange[] = [];
  let taken = 0;
  for (const at of findOccurrences(folded, needle, !!options.wholeWord)) {
    const start = map[at];
    if (start < taken) continue;
    let end = map[at + needle.length - 1] + 1;
    while (end < text.length && foldForSearch(text[end], options).folded === '') end++;
    ranges.push({ start, end });
    taken = end;
  }
  return ranges;
}

/** `text` with each range replaced by `replacement`, written exactly as given. */
export function replaceRanges(
  text: string,
  ranges: readonly TextRange[],
  replacement: string
): string {
  let out = '';
  let last = 0;
  for (const { start, end } of [...ranges].sort((a, b) => a.start - b.start)) {
    out += text.slice(last, start) + replacement;
    last = end;
  }
  return out + text.slice(last);
}

/**
 * The font size that makes text `measured` wide fit `available`, never below `MIN_SHRINK_RATIO` of
 * `size`, in half points like the editor's own sizes.
 */
export function fitSize(size: number, measured: number, available: number): number {
  if (measured <= available || measured <= 0) return size;
  const fitted = Math.floor(((size * available) / measured) * 2) / 2;
  return Math.max(Math.ceil(size * MIN_SHRINK_RATIO * 2) / 2, fitted);
}
