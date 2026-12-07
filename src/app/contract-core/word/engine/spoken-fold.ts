/**
 * Folds spoken text for matching: the speech service spells the same Arabic word with or without
 * hamza, taa marbuta or alef maqsura, and English with any case. Folding keeps the length, so an
 * index found in the folded text is the same index in the original.
 */
const FOLD: Record<string, string> = { 'أ': 'ا', 'إ': 'ا', 'آ': 'ا', 'ٱ': 'ا', 'ة': 'ه', 'ى': 'ي', '’': "'" };

/** Short vowels, shadda and tatweel, which the recogniser sometimes adds and matching ignores. */
const MARKS = /[ً-ٰٟـ]/g;

export const stripMarks = (s: string) => s.replace(MARKS, '');

export function foldSpoken(s: string): string {
  let out = '';
  for (const c of s) out += FOLD[c] ?? (c.length === 1 ? c.toLowerCase().charAt(0) : c);
  return out;
}

/** Whole words are bounded by spaces or the ends of the text: \b does not work for Arabic. */
export const escapeRegExp = (s: string) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
