import { ARABIC_INDIC_ZERO, EASTERN_ARABIC_ZERO, KASHIDA, MIRRORED, TASHKEEL } from '../constants/ocr-arabic-text.constants';
import { OcrDigitStyle } from '../enums/ocr-digit-style.enum';

/** Writes every digit in one system; `Keep` leaves the text alone. Linear in the text. */
export function convertDigits(text: string, style: OcrDigitStyle): string {
  if (style === OcrDigitStyle.Keep) return text;
  if (style === OcrDigitStyle.Latin) {
    return text.replace(/[\u0660-\u0669\u06f0-\u06f9]/g, digit => {
      const code = digit.charCodeAt(0);
      return String(code - (code >= EASTERN_ARABIC_ZERO ? EASTERN_ARABIC_ZERO : ARABIC_INDIC_ZERO));
    });
  }
  return text.replace(/[0-9]/g, digit => String.fromCharCode(ARABIC_INDIC_ZERO + Number(digit)));
}

/** Removes the marks and the stroke that make Arabic search miss: diacritics and kashida. */
export function simplifyArabic(text: string, options: { tashkeel: boolean; kashida: boolean }): string {
  let result = text;
  if (options.tashkeel) result = result.replace(TASHKEEL, '');
  if (options.kashida) result = result.replace(KASHIDA, '');
  return result;
}

/** Swaps each bracket for its partner: a visual reading of right-to-left text shows them mirrored. */
export function mirrorBrackets(text: string): string {
  let result = '';
  for (const char of text) result += MIRRORED[char] ?? char;
  return result;
}
