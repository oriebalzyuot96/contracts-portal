import type { OcrLine } from '../models/ocr-line.model';

/** The middle height of the recognised words, or 0 when there are none: the page's own measure for "one letter". */
export function medianGlyphHeight(lines: readonly OcrLine[]): number {
  const heights: number[] = [];
  for (const line of lines) for (const word of line.words) heights.push(word.box.height);
  if (!heights.length) return 0;
  heights.sort((a, b) => a - b);
  return heights[heights.length >> 1];
}
