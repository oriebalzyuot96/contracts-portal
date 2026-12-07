import { BOX_PRECHECK_RATIO, CHUNK_RATIO, CHUNK_WINDOW_MAX, CHUNK_WINDOW_MIN, EMPTY_COLUMN_INK, LONG_LINE_RATIO, SPACE_GAP, SPACE_GAP_RATIO } from '../constants/ocr-line-split.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrLinePiece } from '../models/ocr-line-piece.model';
import { inkThreshold } from './ocr-skew.util';

/** Ink in each column of the box (dark pixels per column), by the box's own Otsu level, and the height of the rows that hold ink. */
function inkProfile(image: OcrImage, box: OcrBox): { columns: Float32Array; textHeight: number } {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const width = Math.max(1, Math.min(image.width, Math.ceil(box.x + box.width)) - x0);
  const height = Math.max(1, Math.min(image.height, Math.ceil(box.y + box.height)) - y0);
  const crop = { width, height, data: new Uint8Array(width * height) };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = ((y0 + y) * image.width + x0 + x) * 4;
      crop.data[y * width + x] = (image.data[p] * 77 + image.data[p + 1] * 150 + image.data[p + 2] * 29) >> 8;
    }
  }
  const level = inkThreshold(crop);
  const columns = new Float32Array(width);
  let top = height;
  let bottom = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (crop.data[y * width + x] > level) continue;
      columns[x]++;
      if (y < top) top = y;
      bottom = y;
    }
  }
  return { columns, textHeight: bottom >= top ? bottom - top + 1 : height };
}

/** The median length of the empty stretches between ink in the line: the typical gap between glyphs (spaces are too few to move it). 0 without any. */
function typicalGap(ink: Float32Array, empty: number): number {
  const lengths: number[] = [];
  let first = 0;
  while (first < ink.length && ink[first] <= empty) first++;
  let last = ink.length - 1;
  while (last > first && ink[last] <= empty) last--;
  let start = -1;
  for (let x = first; x <= last + 1; x++) {
    const blank = x <= last && ink[x] <= empty;
    if (blank && start < 0) start = x;
    if (!blank && start >= 0) {
      lengths.push(x - start);
      start = -1;
    }
  }
  return lengths.length ? lengths.sort((a, b) => a - b)[Math.floor(lengths.length / 2)] : 0;
}

/** The centre and length of the widest empty stretch of columns inside [from, to) that is at least `minimum` wide, or null when there is none. */
function widestGap(ink: Float32Array, from: number, to: number, empty: number, minimum = 1): { at: number; length: number } | null {
  let best: { at: number; length: number } | null = null;
  let bestLength = 0;
  let start = -1;
  for (let x = from; x <= to; x++) {
    const blank = x < to && ink[x] <= empty;
    if (blank && start < 0) start = x;
    if (!blank && start >= 0) {
      if (x - start > bestLength && x - start >= minimum) {
        bestLength = x - start;
        best = { at: (start + x) / 2, length: x - start };
      }
      start = -1;
    }
  }
  return best;
}

/**
 * Cuts a long text line into pieces the reader handles well. The line height is measured from the
 * rows that hold ink, not from the box, because the detector grows its boxes a lot around long
 * lines (a 44 px bold line comes in a box more than twice as tall). The cut is at the widest empty
 * stretch near a piece width of about 18 characters, which is a space between words unless the word is
 * longer than the window (then it is the narrow gap between two letters, or a plain cut). Each
 * piece says whether the cut before it fell on a real space, so the readings can be joined with or
 * without one. A line that is not long comes back as it is. Linear in the box pixels plus the
 * piece count.
 */
export function splitLongBox(image: OcrImage, box: OcrBox): OcrLinePiece[] {
  const whole: OcrLinePiece[] = [{ box, spaceBefore: false }];
  if (box.width / box.height < BOX_PRECHECK_RATIO) return whole;
  const { columns: ink, textHeight } = inkProfile(image, box);
  if (box.width / textHeight <= LONG_LINE_RATIO) return whole;
  const aim = CHUNK_RATIO * textHeight;
  const empty = EMPTY_COLUMN_INK * textHeight;
  const typical = typicalGap(ink, empty);
  const spaceWidth = Math.max(SPACE_GAP * textHeight, SPACE_GAP_RATIO * typical);
  const cuts: { at: number; space: boolean; ratio: number }[] = [];
  let start = 0;
  while (ink.length - start > aim * CHUNK_WINDOW_MAX) {
    const from = Math.floor(start + aim * CHUNK_WINDOW_MIN);
    const to = Math.min(ink.length, Math.floor(start + aim * CHUNK_WINDOW_MAX));
    const gap = widestGap(ink, from, to, empty, spaceWidth) ?? widestGap(ink, from, to, empty);
    const cut = { at: gap?.at ?? start + aim, space: !!gap && gap.length >= spaceWidth, ratio: gap && typical > 0 ? gap.length / typical : 0 };
    cuts.push(cut);
    start = cut.at;
  }
  const edges = [0, ...cuts.map(cut => cut.at), ink.length];
  return edges.slice(1).map((edge, index) => ({
    box: { x: box.x + edges[index], y: box.y, width: edge - edges[index], height: box.height },
    spaceBefore: index > 0 && cuts[index - 1].space,
    gapRatio: index > 0 ? cuts[index - 1].ratio : 0,
  }));
}
