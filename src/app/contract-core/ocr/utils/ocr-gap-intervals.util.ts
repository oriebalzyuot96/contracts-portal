import { GAP_HEIGHT_FACTOR } from '../constants/ocr-table.constants';
import type { OcrInterval } from '../models/ocr-interval.model';
import type { OcrLine } from '../models/ocr-line.model';

function sortedWords(line: OcrLine) {
  return line.words.slice().sort((a, b) => a.box.x - b.box.x);
}

/** The empty stretches between neighbouring words that are wider than 1.2 letter heights, left to right. O(w log w) in the line's words. */
export function gapIntervals(line: OcrLine): OcrInterval[] {
  const words = sortedWords(line);
  const limit = GAP_HEIGHT_FACTOR * line.box.height;
  const gaps: OcrInterval[] = [];
  for (let i = 1; i < words.length; i++) {
    const start = words[i - 1].box.x + words[i - 1].box.width;
    const end = words[i].box.x;
    if (end - start > limit) gaps.push({ start, end });
  }
  return gaps;
}

/** The runs of words between the gaps of `gapIntervals`: the cells of one row of text. O(w log w). */
export function wordRuns(line: OcrLine): OcrInterval[] {
  const words = sortedWords(line);
  if (!words.length) return [];
  const runs: OcrInterval[] = [];
  let start = words[0].box.x;
  for (const gap of gapIntervals(line)) {
    runs.push({ start, end: gap.start });
    start = gap.end;
  }
  const last = words[words.length - 1].box;
  runs.push({ start, end: last.x + last.width });
  return runs;
}

/** Length of the stretch two intervals share, 0 when they are apart. */
export function overlapLength(a: OcrInterval, b: OcrInterval): number {
  return Math.max(0, Math.min(a.end, b.end) - Math.max(a.start, b.start));
}
