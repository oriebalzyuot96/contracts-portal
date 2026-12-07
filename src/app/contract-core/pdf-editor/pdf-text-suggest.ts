import { BUILT_IN_WORDS } from './constants/text-suggest.constants';

/** Arabic letters compared without diacritics, tatweel or the alef / yaa / taa marbuta variants. */
export function normalizeWord(word: string): string {
  return word
    .toLowerCase()
    .replace(/[ً-ٰٟـ]/g, '')
    .replace(/[إأآٱ]/g, 'ا')
    .replace(/ى/g, 'ي')
    .replace(/ة/g, 'ه');
}

/** How many times each word of the document appears (words of two letters or more). */
export function countWords(texts: readonly string[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const text of texts) {
    for (const word of text.match(/[\p{L}][\p{L}\p{M}'’-]*/gu) ?? []) {
      if (word.length < 3) continue;
      counts.set(word, (counts.get(word) ?? 0) + 1);
    }
  }
  return counts;
}

/**
 * Words that complete `prefix` (at least two letters): the document's own words first, the more
 * often used the earlier, then the built-in words; never the prefix itself. The case of what was
 * typed is kept: "Wel" gives "Welcome".
 */
export function suggestWords(
  prefix: string,
  documentWords: ReadonlyMap<string, number>,
  limit = 4,
  builtIn: readonly string[] = BUILT_IN_WORDS
): string[] {
  if (prefix.length < 2) return [];
  const key = normalizeWord(prefix);
  const seen = new Set<string>();
  const found: { word: string; score: number }[] = [];
  const consider = (word: string, score: number): void => {
    const normal = normalizeWord(word);
    if (normal === key || !normal.startsWith(key) || seen.has(normal)) return;
    seen.add(normal);
    found.push({ word, score });
  };
  for (const [word, count] of documentWords) consider(word, 1000 + count);
  builtIn.forEach((word, index) => consider(word, 500 - index / 1000));
  found.sort((a, b) => b.score - a.score || a.word.length - b.word.length);
  return found.slice(0, limit).map(({ word }) => matchCase(prefix, word));
}

/** The suggestion written the way the person started it: Capitalized or UPPER when they typed so. */
export function matchCase(typed: string, word: string): string {
  if (!/[A-Za-z]/.test(typed)) return word;
  if (typed === typed.toUpperCase() && typed.length > 1) return word.toUpperCase();
  if (typed[0] === typed[0].toUpperCase()) return word[0].toUpperCase() + word.slice(1);
  return word;
}

/** The word being typed just before `caret`: its start and its letters so far. */
export function wordBefore(text: string, caret: number): { start: number; prefix: string } {
  const before = text.slice(0, caret);
  const match = before.match(/[\p{L}\p{M}'’-]*$/u);
  const prefix = match ? match[0] : '';
  return { start: caret - prefix.length, prefix };
}

/** The text with the word before `caret` completed to `word` and a space after it; the new caret. */
export function acceptSuggestion(text: string, caret: number, word: string): { text: string; caret: number } {
  const { start } = wordBefore(text, caret);
  const after = text.slice(caret);
  const spaced = after.startsWith(' ') ? '' : ' ';
  const next = text.slice(0, start) + word + spaced + after;
  return { text: next, caret: start + word.length + 1 };
}

const SUGGEST_LIST_HEIGHT = 40;
const SUGGEST_GAP = 4;

/** Where the suggestion list's top edge goes: under the caret, or above it when the list would run past the limit. */
export function suggestTop(caretTop: number, caretBottom: number, limit: number): number {
  const below = caretBottom + SUGGEST_GAP;
  return below + SUGGEST_LIST_HEIGHT > limit ? caretTop - SUGGEST_LIST_HEIGHT - SUGGEST_GAP : below;
}
