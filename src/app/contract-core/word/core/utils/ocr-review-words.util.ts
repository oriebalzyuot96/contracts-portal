import type { OcrPageResult } from '../../../ocr/models/ocr-page-result.model';
import type { OcrReviewWord } from '../models/ocr-review-word.model';

/** The words of one page read with less than `confidence`, in reading order, at most `limit` of them (the weakest are kept). O(n log n). */
export function reviewWords(page: OcrPageResult, confidence: number, limit: number): OcrReviewWord[] {
  const weak = page.lines.flatMap(line => line.words).filter(word => word.confidence < confidence);
  const kept = new Set(
    weak
      .slice()
      .sort((a, b) => a.confidence - b.confidence)
      .slice(0, limit),
  );
  return weak.filter(word => kept.has(word)).map(word => ({ text: word.text, box: word.box, confidence: word.confidence, fixed: false }));
}

/**
 * The text with one word put right: the first place the read word stands as a whole word (between
 * spaces, line breaks or the ends) is replaced. The text comes back unchanged when the word is no
 * longer there (the person already edited it). O(length).
 */
export function correctWordIn(text: string, read: string, right: string): string {
  if (!read) return text;
  let from = 0;
  while (from <= text.length) {
    const at = text.indexOf(read, from);
    if (at < 0) return text;
    const before = at === 0 || /\s/.test(text[at - 1]);
    const after = at + read.length === text.length || /\s/.test(text[at + read.length]);
    if (before && after) return text.slice(0, at) + right + text.slice(at + read.length);
    from = at + 1;
  }
  return text;
}
