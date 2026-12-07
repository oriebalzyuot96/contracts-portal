import { EMPTY_COLUMN_INK, SPACE_GAP, SPACE_GAP_RATIO } from '../constants/ocr-line-split.constants';
import { SEGMENT_MAX_COUNT, SEGMENT_MIN_WIDTH } from '../constants/ocr-word-segments.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrImage } from '../models/ocr-image.model';
import { inkThreshold } from './ocr-skew.util';

interface InkWord {
  from: number;
  to: number;
}

/** The words of a line as stretches of inked columns separated by spaces, in columns of the box (left to right), with the typical gap between letters. O(box pixels). */
function inkWords(image: OcrImage, box: OcrBox): { x0: number; width: number; height: number; words: InkWord[]; typical: number } | null {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const width = Math.min(image.width, Math.ceil(box.x + box.width)) - x0;
  const height = Math.min(image.height, Math.ceil(box.y + box.height)) - y0;
  if (width < 1 || height < 1) return null;
  const gray = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = ((y0 + y) * image.width + x0 + x) * 4;
      gray[y * width + x] = (image.data[p] * 77 + image.data[p + 1] * 150 + image.data[p + 2] * 29) >> 8;
    }
  }
  const level = inkThreshold({ width, height, data: gray });
  const columns = new Uint32Array(width);
  for (let at = 0; at < gray.length; at++) if (gray[at] <= level) columns[at % width]++;
  const empty = EMPTY_COLUMN_INK * height;
  const runs: { from: number; to: number }[] = [];
  const gaps: number[] = [];
  let start = -1;
  let last = -1;
  for (let x = 0; x < width; x++) {
    if (columns[x] <= empty) continue;
    if (start < 0) start = x;
    else if (x - last > 1) {
      runs.push({ from: start, to: last + 1 });
      gaps.push(x - last - 1);
      start = x;
    }
    last = x;
  }
  if (start >= 0) runs.push({ from: start, to: last + 1 });
  if (!runs.length) return null;
  const typical = gaps.length ? gaps.slice().sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : 0;
  const space = Math.max(SPACE_GAP * height, SPACE_GAP_RATIO * typical);
  const words: { from: number; to: number }[] = [{ ...runs[0] }];
  for (let i = 1; i < runs.length; i++) {
    if (gaps[i - 1] >= space) words.push({ ...runs[i] });
    else words[words.length - 1].to = runs[i].to;
  }
  return { x0, width, height, words, typical };
}

/**
 * Cuts a line's box at its spaces into one box per word, by the empty stretches between the inked
 * columns: a stretch is a space when it is wide next to the text height and to the typical gap
 * between letters. Specks narrower than half the text height are dropped. An empty list when the
 * line is not cut into a sensible number of words. O(box pixels).
 */
export function wordSegments(image: OcrImage, box: OcrBox): OcrBox[] {
  const found = inkWords(image, box);
  if (!found) return [];
  const { x0, width, height, words, typical } = found;
  const kept = words.filter(word => word.to - word.from >= height * SEGMENT_MIN_WIDTH);
  if (kept.length < 2 || kept.length > SEGMENT_MAX_COUNT) return [];
  const pad = Math.max(1, Math.round(typical));
  return kept.map(word => {
    const left = Math.max(0, word.from - pad);
    const right = Math.min(width, word.to + pad);
    return { x: x0 + left, y: box.y, width: right - left, height: box.height };
  });
}

