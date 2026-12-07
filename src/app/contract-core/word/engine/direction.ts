/** Script direction of text, kept apart from the layout engine so the app shell can use it without loading layout. */
export const RTL_CHAR = /[֐-ࣿיִ-﷿ﹰ-﻿]/;
export const LTR_CHAR = /[A-Za-zÀ-ɏͰ-ϿЀ-ӿ]/;
export const COMBINING = /[̀-ͯؐ-ًؚ-ٰٟۖ-ۭ‍]/;

export function strongDirection(text: string): 'rtl' | 'ltr' | null {
  for (const ch of text) {
    if (RTL_CHAR.test(ch)) return 'rtl';
    if (LTR_CHAR.test(ch)) return 'ltr';
  }
  return null;
}
