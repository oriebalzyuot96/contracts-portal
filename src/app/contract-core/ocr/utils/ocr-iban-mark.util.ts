import { IBAN_CONFIRMED_CONFIDENCE, IBAN_FLAG_CONFIDENCE } from '../constants/ocr-iban.constants';
import type { OcrLine } from '../models/ocr-line.model';
import { ibanRanges } from './ocr-iban.util';

/**
 * Settles the confidence of account numbers in a finished line, never the text. A run of words that
 * passes the mod-97 check is confirmed (at least IBAN_CONFIRMED_CONFIDENCE, so it is not listed for
 * review); a run that fails is marked doubtful (at most IBAN_FLAG_CONFIDENCE). It works on the whole
 * line, after long lines are joined, so a piece cut in the middle of an account number is never
 * judged alone. The line's confidence follows its words. O(words x longest length).
 */
export function markIbans(line: OcrLine): OcrLine {
  const marks = new Map<number, boolean>();
  for (const range of ibanRanges(line.words.map(word => word.text))) {
    for (let index = range.from; index < range.to; index++) marks.set(index, range.valid);
  }
  if (!marks.size) return line;
  const words = line.words.map((word, index) => {
    const valid = marks.get(index);
    if (valid === undefined) return word;
    return { ...word, confidence: valid ? Math.max(word.confidence, IBAN_CONFIRMED_CONFIDENCE) : Math.min(word.confidence, IBAN_FLAG_CONFIDENCE) };
  });
  return { ...line, words, confidence: Math.min(...words.map(word => word.confidence)) };
}
