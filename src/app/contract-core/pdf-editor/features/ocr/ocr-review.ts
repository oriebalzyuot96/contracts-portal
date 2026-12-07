import type { OcrPageResult } from '../../../ocr/models/ocr-page-result.model';
import type { OcrResultMap } from '../../types/ocr-result-map.types';
import type { OcrReviewItem } from '../../models/ocr-review-item.model';
import { REVIEW_THRESHOLD } from '../../constants/ocr-review.constants';
import { invalidIbanRanges } from '../../../ocr/utils/ocr-iban.util';

/** The words to double-check, weakest first. One pass over every word. */
export function reviewItems(results: OcrResultMap, threshold = REVIEW_THRESHOLD): OcrReviewItem[] {
  const items: OcrReviewItem[] = [];
  results.forEach((result, page) => {
    result.lines.forEach((line, lineIndex) => {
      const failing = new Set(invalidIbanRanges(line.words.map(word => word.text)).flatMap(([from, to]) => Array.from({ length: to - from }, (_, k) => from + k)));
      line.words.forEach((word, wordIndex) => {
        if (word.confidence < threshold) {
          items.push({
            id: `${page}:${lineIndex}:${wordIndex}`,
            page,
            line: lineIndex,
            word: wordIndex,
            text: word.text,
            confidence: word.confidence,
            ...(failing.has(wordIndex) ? { ibanCheck: true } : {}),
          });
        }
      });
    });
  });
  return items.sort((a, b) => a.confidence - b.confidence);
}

/** A copy of one page's result with one word's text replaced (and trusted). */
export function correctWord(result: OcrPageResult, line: number, word: number, text: string): OcrPageResult {
  const lines = result.lines.map((current, index) => {
    if (index !== line) return current;
    const words = current.words.map((candidate, position) =>
      position === word ? { ...candidate, text, confidence: 1 } : candidate
    );
    return { ...current, words, text: words.map(candidate => candidate.text).join(' ') };
  });
  return { ...result, lines };
}
