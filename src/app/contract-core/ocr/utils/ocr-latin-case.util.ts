import { LATIN_CASE_AMBIGUOUS, LATIN_CASE_KEEP_PREFIXES } from '../constants/ocr-latin-case.constants';

const LATIN_WORD = /^[A-Za-z]+$/;
const isLower = (char: string): boolean => char >= 'a' && char <= 'z';

/**
 * Puts right a capital that stands inside a word written in lower case. Letters such as V, W, O,
 * S, U, X, Z, C, K and P look the same in both cases and differ only in size, so the reader
 * sometimes returns "InVoice" for "Invoice". A word that starts with a capital or a small letter,
 * has one of those capitals between small letters and carries on in small letters is lowered at
 * that place. Words in capitals, names such as "McCain", and words with other capitals are not
 * changed. O(length).
 */
export function fixLatinCase(word: string): string {
  if (word.length < 4 || !LATIN_WORD.test(word) || LATIN_CASE_KEEP_PREFIXES.some(prefix => word.startsWith(prefix))) return word;
  if (word === word.toUpperCase()) return word;
  const letters = word.split('');
  let changed = false;
  // A small first letter and then a capital is a brand style ("iPhone", "eBay"), not a misread.
  const first = isLower(letters[0]) ? 2 : 1;
  for (let i = first; i < letters.length - 1; i++) {
    if (LATIN_CASE_AMBIGUOUS.includes(letters[i]) && isLower(letters[i - 1]) && isLower(letters[i + 1])) {
      letters[i] = letters[i].toLowerCase();
      changed = true;
    }
  }
  return changed ? letters.join('') : word;
}
