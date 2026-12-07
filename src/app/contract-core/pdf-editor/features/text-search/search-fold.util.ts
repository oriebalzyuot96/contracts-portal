import type { FoldedText, FoldOptions } from '../../types/text-search.types';

/** Harakat, Quranic marks, tatweel, and the marks that only steer direction or joining. */
const ARABIC_MARKS = /[\u064b-\u065f\u0670\u06d6-\u06ed\u0640]/;
const INVISIBLE = /[\u200c-\u200f\u061c\u2066-\u2069\ufeff]/;
const LATIN_MARKS = /[\u0300-\u036f]/;
/** Arabic presentation forms and Latin ligatures, which stand for ordinary letters. */
const COMPATIBILITY = /[\ufb00-\ufb06\ufb50-\ufdff\ufe70-\ufefc]/;
const ARABIC_INDIC_ZERO = 0x0660;
const EASTERN_ARABIC_ZERO = 0x06f0;

/** Letters people type one for another: every alef, hamza seats, alef maqsura and ta marbuta. */
const ARABIC_LETTERS: Readonly<Record<string, string>> = {
  آ: 'ا',
  أ: 'ا',
  إ: 'ا',
  ٱ: 'ا',
  ؤ: 'و',
  ئ: 'ي',
  ى: 'ي',
  ی: 'ي',
  ة: 'ه',
  ک: 'ك',
};

function foldLetter(letter: string, options: FoldOptions): string {
  if (INVISIBLE.test(letter)) return '';
  if (!options.matchDiacritics && ARABIC_MARKS.test(letter)) return '';
  const arabic = ARABIC_LETTERS[letter];
  if (arabic) return arabic;
  const code = letter.charCodeAt(0);
  if (code >= ARABIC_INDIC_ZERO && code <= ARABIC_INDIC_ZERO + 9) {
    return String(code - ARABIC_INDIC_ZERO);
  }
  if (code >= EASTERN_ARABIC_ZERO && code <= EASTERN_ARABIC_ZERO + 9) {
    return String(code - EASTERN_ARABIC_ZERO);
  }
  if (/\s/.test(letter)) return ' ';
  if (code < 0x80) return options.matchCase ? letter : letter.toLowerCase();
  let out = letter;
  if (!options.matchDiacritics) {
    out = '';
    for (const part of letter.normalize('NFD')) if (!LATIN_MARKS.test(part)) out += part;
  }
  return options.matchCase ? out : out.toLowerCase();
}

/**
 * Text as it is compared in a search, with each folded character's index in the original.
 * Arabic is matched the way people type it: harakat and tatweel are ignored, the alef forms are
 * one letter, hamza on a seat matches the seat, alef maqsura matches ya and ta marbuta matches
 * ha; digits match in either system. Latin is matched without case and accents unless asked.
 */
export function foldForSearch(text: string, options: FoldOptions = {}): FoldedText {
  let folded = '';
  const map: number[] = [];
  for (let index = 0; index < text.length; index++) {
    const unit = text[index];
    const expanded = COMPATIBILITY.test(unit) ? unit.normalize('NFKC') : unit;
    for (const letter of expanded) {
      for (const out of foldLetter(letter, options)) {
        if (out === ' ' && folded.endsWith(' ')) continue;
        folded += out;
        map.push(index);
      }
    }
  }
  return options.matchDiacritics ? withMarksInOrder(folded, map) : { folded, map };
}

/** Marks stacked on one letter compare the same whichever way they were typed or stored. */
function withMarksInOrder(folded: string, map: readonly number[]): FoldedText {
  const chars = [...folded];
  const indexes = [...map];
  for (let start = 0; start < chars.length; start++) {
    if (!ARABIC_MARKS.test(chars[start])) continue;
    let end = start;
    while (end < chars.length && ARABIC_MARKS.test(chars[end])) end++;
    const order = Array.from({ length: end - start }, (_, k) => start + k).sort((a, b) =>
      chars[a] < chars[b] ? -1 : chars[a] > chars[b] ? 1 : 0
    );
    const sortedChars = order.map(k => chars[k]);
    const sortedIndexes = order.map((_, k) => indexes[start + k]);
    sortedChars.forEach((ch, k) => (chars[start + k] = ch));
    sortedIndexes.forEach((at, k) => (indexes[start + k] = at));
    start = end - 1;
  }
  return { folded: chars.join(''), map: indexes };
}

const WORD_CHARACTER = /[\p{L}\p{N}\p{M}_]/u;

/** Every place `needle` occurs in `haystack` (both folded), as start offsets. */
export function findOccurrences(haystack: string, needle: string, wholeWord: boolean): number[] {
  const found: number[] = [];
  if (!needle) return found;
  for (let at = haystack.indexOf(needle); at >= 0; at = haystack.indexOf(needle, at + 1)) {
    if (wholeWord) {
      const before = haystack[at - 1];
      const after = haystack[at + needle.length];
      if ((before && WORD_CHARACTER.test(before)) || (after && WORD_CHARACTER.test(after))) {
        continue;
      }
    }
    found.push(at);
  }
  return found;
}
