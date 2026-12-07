import { OcrDirection } from '../enums/ocr-direction.enum';
import { OcrDigitStyle } from '../enums/ocr-digit-style.enum';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrOptions } from '../models/ocr-options.model';
import { convertDigits, simplifyArabic } from './ocr-arabic-text.util';

const ARABIC_LETTER = /[\u0600-\u06ff\u0750-\u077f\ufb50-\ufdff\ufe70-\ufeff]/;

/** Applies the text choices of the options (digit system, diacritics, kashida) to a line and its words. */
export function normalizeLine(line: OcrLine, options: OcrOptions): OcrLine {
  let digits = options.digits ?? OcrDigitStyle.Keep;
  const latinCount = line.text.match(/[A-Za-z]/g)?.length ?? 0;
  const arabicCount = line.text.match(/[\u0621-\u064a]/g)?.length ?? 0;
  if (digits === OcrDigitStyle.Keep && latinCount >= 2 && latinCount >= arabicCount && /[\u0660-\u0669\u06f0-\u06f9]/.test(line.text)) {
    digits = OcrDigitStyle.Latin;
  } else if (digits === OcrDigitStyle.Keep && latinCount === 0 && line.direction === OcrDirection.RightToLeft && ARABIC_LETTER.test(line.text)) {
    digits = OcrDigitStyle.ArabicIndic;
  }
  if (digits === OcrDigitStyle.Keep && !options.stripTashkeel && !options.stripKashida) return line;
  const apply = (text: string) =>
    convertDigits(simplifyArabic(text, { tashkeel: !!options.stripTashkeel, kashida: !!options.stripKashida }), digits);
  const words = line.words.map(word => ({ ...word, text: apply(word.text) })).filter(word => word.text.length > 0);
  return { ...line, words, text: words.map(word => word.text).join(' ') };
}
