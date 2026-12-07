export const MAX_ACCEPTED = 500;
export const LIST_SIZE = 5;
export const POINTS_TO_PX = 96 / 72;
/** Pause in typing after which the completion words are gathered again from the changed document. */
export const INDEX_DELAY_MS = 600;

/** Pause after a caret move before the completion words and suggestion facts are gathered ahead of the first keystroke. */
export const WARM_DELAY_MS = 400;

/** Characters of the document read for completion words: about a hundred and fifty pages. */
export const WORDS_TEXT_BUDGET = 400_000;

export const DEFINITIONS_HEADING = /(التعريفات|تعريفات|التعاريف|definitions|interpretation)/i;

/** Arabic letters that join the letter after them; the rest (ا د ذ ر ز و and their forms, ء ة) end a joined group. */
export const JOINS_NEXT = /[ئبتث-خس-غـ-هىيپچکگی]/;
