/** Arabic marks above and below letters (fathah, dammah, kasrah, shaddah, sukun, tanwin, dagger alef). */
export const TASHKEEL = /[\u064b-\u065f\u0670\u06d6-\u06ed]/g;

/** The elongation stroke (tatweel). */
export const KASHIDA = /\u0640/g;

/** Bracket pairs that print mirrored in right-to-left text, so a visual reading has to swap them. */
export const MIRRORED: Readonly<Record<string, string>> = {
  '(': ')',
  ')': '(',
  '[': ']',
  ']': '[',
  '{': '}',
  '}': '{',
  '<': '>',
  '>': '<',
  '\u00ab': '\u00bb',
  '\u00bb': '\u00ab',
};

export const ARABIC_INDIC_ZERO = 0x0660;
export const EASTERN_ARABIC_ZERO = 0x06f0;
