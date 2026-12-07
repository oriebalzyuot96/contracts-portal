/** Letters and digits written left to right: Latin letters, Western digits and Arabic-Indic and Eastern Arabic-Indic digits. */
export const LEFT_TO_RIGHT_TEXT = /[A-Za-z0-9\u00c0-\u024f\u0660-\u0669\u06f0-\u06f9]/;

/** Latin letters. */
export const LATIN_LETTER = /[A-Za-z\u00c0-\u024f]/;

/** Arabic letters (not digits). */
export const ARABIC_LETTER = /[\u0600-\u065f\u066a-\u06ef\u06fa-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;

/** Any letter or digit: a word without one is punctuation only. */
export const WORD_CHARACTER = /[\p{L}\p{N}]/u;

/** Brackets at the outer edge of a left-to-right run. */
export const LEADING_BRACKETS = /^[()[\]{}<>\u00ab\u00bb]+/;
export const TRAILING_BRACKETS = /[()[\]{}<>\u00ab\u00bb]+$/;

/** The closing bracket of each opening one. */
export const CLOSER_OF: Readonly<Record<string, string>> = { '(': ')', '[': ']', '{': '}' };
