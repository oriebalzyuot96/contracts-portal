import { STRAY_MARK, STRAY_MARK_CONFIDENCE } from '../constants/ocr-stray-marks.constants';
import { OcrDirection } from '../enums/ocr-direction.enum';
import type { OcrLine } from '../models/ocr-line.model';

/**
 * Drops the one-character words `l`, `I` and `|` that a right-to-left line shows between Arabic
 * words: a speck (a stray stroke, the tail of a mark) the reader took for a letter. They are kept
 * when the reader was sure of them, and a line that is all such marks is left alone. O(words).
 */
export function withoutStrayMarks(line: OcrLine): OcrLine {
  if (line.direction !== OcrDirection.RightToLeft) return line;
  const words = line.words.filter(word => !(STRAY_MARK.test(word.text) && word.confidence < STRAY_MARK_CONFIDENCE));
  if (words.length === line.words.length || !words.length) return line;
  return { ...line, words, text: words.map(word => word.text).join(' ') };
}
