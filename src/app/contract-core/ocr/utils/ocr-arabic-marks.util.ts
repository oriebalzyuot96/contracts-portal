import {
  CHEVRON_END_SHARE,
  CHEVRON_PAIR_GAP,
  CHEVRON_PAIR_LEVEL,
  CHEVRON_TIP_SPREAD,
  MARK_BOX_PAD,
  MARK_MAX_FILL,
  MARK_MAX_HEIGHT,
  MARK_MAX_WIDTH,
  MARK_MIN_PIXELS,
  MARK_SLANT_ASPECT,
  MARK_SLANT_RISE,
  MARK_UPRIGHT_ASPECT,
} from '../constants/ocr-arabic-marks.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrImage } from '../models/ocr-image.model';
import { inkThreshold } from './ocr-skew.util';

/**
 * A copy of a line's picture with its diacritics painted over, where the copy sits on the page, the
 * box of the line inside the copy (trimmed to the ink that is left), and how many marks were taken out.
 */
export interface UnmarkedLine {
  readonly image: OcrImage;
  readonly x: number;
  readonly y: number;
  readonly box: OcrBox;
  readonly found: number;
}

interface Blob {
  readonly pixels: number[];
  left: number;
  right: number;
  top: number;
  bottom: number;
}

/** The ink blobs of a mask (8-connected), each with its pixels and box. O(pixels). */
function blobsOf(ink: Uint8Array, width: number, height: number): Blob[] {
  const seen = new Uint8Array(ink.length);
  const stack = new Int32Array(ink.length);
  const blobs: Blob[] = [];
  for (let start = 0; start < ink.length; start++) {
    if (!ink[start] || seen[start]) continue;
    const blob: Blob = { pixels: [], left: width, right: -1, top: height, bottom: -1 };
    let size = 0;
    stack[size++] = start;
    seen[start] = 1;
    while (size > 0) {
      const at = stack[--size];
      blob.pixels.push(at);
      const x = at % width;
      const y = (at - x) / width;
      blob.left = Math.min(blob.left, x);
      blob.right = Math.max(blob.right, x);
      blob.top = Math.min(blob.top, y);
      blob.bottom = Math.max(blob.bottom, y);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const ny = y + dy;
          if (nx < 0 || ny < 0 || nx >= width || ny >= height) continue;
          const next = ny * width + nx;
          if (ink[next] && !seen[next]) {
            seen[next] = 1;
            stack[size++] = next;
          }
        }
      }
    }
    blobs.push(blob);
  }
  return blobs;
}

/** True when the blob closes around background it does not reach from its box edge, as the ring of a sukun does. O(box). */
function hasHole(blob: Blob, width: number): boolean {
  const w = blob.right - blob.left + 1;
  const h = blob.bottom - blob.top + 1;
  if (w < 3 || h < 3) return false;
  const own = new Uint8Array(w * h);
  for (const at of blob.pixels) {
    const x = at % width;
    own[((at - x) / width - blob.top) * w + x - blob.left] = 1;
  }
  const reached = new Uint8Array(w * h);
  const queue: number[] = [];
  for (let x = 0; x < w; x++) queue.push(x, (h - 1) * w + x);
  for (let y = 0; y < h; y++) queue.push(y * w, y * w + w - 1);
  while (queue.length) {
    const at = queue.pop() as number;
    if (own[at] || reached[at]) continue;
    reached[at] = 1;
    const x = at % w;
    if (x > 0) queue.push(at - 1);
    if (x < w - 1) queue.push(at + 1);
    if (at >= w) queue.push(at - w);
    if (at < w * (h - 1)) queue.push(at + w);
  }
  for (let at = 0; at < own.length; at++) if (!own[at] && !reached[at]) return true;
  return false;
}

/** How far apart the left and right halves of the blob sit, as a share of its height. */
function rise(blob: Blob, width: number): number {
  const middle = (blob.left + blob.right) / 2;
  let leftSum = 0;
  let leftCount = 0;
  let rightSum = 0;
  let rightCount = 0;
  for (const at of blob.pixels) {
    const x = at % width;
    const y = (at - x) / width;
    if (x < middle) {
      leftSum += y;
      leftCount++;
    } else if (x > middle) {
      rightSum += y;
      rightCount++;
    }
  }
  if (!leftCount || !rightCount) return 0;
  return Math.abs(leftSum / leftCount - rightSum / rightCount) / (blob.bottom - blob.top + 1);
}

/**
 * True for a diacritic and false for a letter's dots. Dots are filled and compact (two side by side
 * sit level); fatha and kasra are slanted strokes, shadda and damma fill little of their box, sukun
 * is a ring, and the small alif above a letter stands upright.
 */
function isMark(blob: Blob, width: number): boolean {
  const w = blob.right - blob.left + 1;
  const h = blob.bottom - blob.top + 1;
  const aspect = w / h;
  if (aspect < MARK_UPRIGHT_ASPECT) return true;
  if (blob.pixels.length / (w * h) < MARK_MAX_FILL) return true;
  if (aspect >= MARK_SLANT_ASPECT && rise(blob, width) >= MARK_SLANT_RISE) return true;
  return hasHole(blob, width);
}

/** The way a chevron points: -1 when its tip is on the left (as in «), 1 on the right, 0 when the blob is not a chevron. O(blob). */
function chevronSide(blob: Blob, width: number): number {
  const w = blob.right - blob.left + 1;
  const h = blob.bottom - blob.top + 1;
  if (w < 3 || h < 4) return 0;
  const middle = (blob.top + blob.bottom) / 2;
  const end = Math.max(1, Math.round(w * CHEVRON_END_SHARE));
  const quarter = h / 4;
  const side = (tipNear: (x: number) => boolean, openNear: (x: number) => boolean): boolean => {
    let tip = 0;
    let high = false;
    let low = false;
    for (const at of blob.pixels) {
      const x = at % width;
      const y = (at - x) / width;
      if (tipNear(x)) {
        tip++;
        if (Math.abs(y - middle) > h * CHEVRON_TIP_SPREAD) return false;
      }
      if (openNear(x)) {
        high ||= y < blob.top + quarter;
        low ||= y > blob.bottom - quarter;
      }
    }
    return tip > 0 && high && low;
  };
  if (side(x => x < blob.left + end, x => x > blob.right - end)) return -1;
  if (side(x => x > blob.right - end, x => x < blob.left + end)) return 1;
  return 0;
}

/**
 * The blobs that are halves of a quotation mark (« or »): two chevrons side by side pointing the
 * same way, at the same height. A lone chevron-like blob is left to the mark rules. O(candidates²).
 */
function quotationHalves(candidates: readonly Blob[], width: number): Set<Blob> {
  const chevrons = candidates.map(blob => ({ blob, side: chevronSide(blob, width) })).filter(item => item.side !== 0);
  const halves = new Set<Blob>();
  for (const a of chevrons) {
    for (const b of chevrons) {
      if (a === b || a.side !== b.side || a.blob.left + a.blob.right >= b.blob.left + b.blob.right) continue;
      const h = Math.max(a.blob.bottom - a.blob.top, b.blob.bottom - b.blob.top) + 1;
      const w = Math.max(a.blob.right - a.blob.left, b.blob.right - b.blob.left) + 1;
      if (Math.abs(a.blob.top - b.blob.top) > h * CHEVRON_PAIR_LEVEL || b.blob.left - a.blob.right > w * CHEVRON_PAIR_GAP) continue;
      halves.add(a.blob);
      halves.add(b.blob);
    }
  }
  return halves;
}

/**
 * The line's box inside the copy, cut down to the rows that still hold ink with a margin: the reader
 * scales the box to a fixed height, so the space the marks left would shrink the letters.
 */
function trimmed(ink: Uint8Array, width: number, height: number, x: number, boxWidth: number): OcrBox {
  let top = height;
  let bottom = -1;
  for (let at = 0; at < ink.length; at++) {
    if (!ink[at]) continue;
    const y = Math.floor(at / width);
    if (y < top) top = y;
    bottom = y;
  }
  if (bottom < top) return { x, y: 0, width: boxWidth, height };
  const pad = Math.max(2, Math.round((bottom - top + 1) * MARK_BOX_PAD));
  const y = Math.max(0, top - pad);
  return { x, y, width: boxWidth, height: Math.min(height, bottom + 1 + pad) - y };
}

/** The average colour of the paper in a one pixel ring around the blob's box. */
function paperAround(blob: Blob, rgba: Uint8Array, ink: Uint8Array, width: number, height: number): [number, number, number] {
  const sum = [0, 0, 0];
  let count = 0;
  for (let y = Math.max(0, blob.top - 1); y <= Math.min(height - 1, blob.bottom + 1); y++) {
    for (let x = Math.max(0, blob.left - 1); x <= Math.min(width - 1, blob.right + 1); x++) {
      const edge = y === blob.top - 1 || y === blob.bottom + 1 || x === blob.left - 1 || x === blob.right + 1;
      const at = y * width + x;
      if (!edge || ink[at]) continue;
      sum[0] += rgba[at * 4];
      sum[1] += rgba[at * 4 + 1];
      sum[2] += rgba[at * 4 + 2];
      count++;
    }
  }
  return count ? [sum[0] / count, sum[1] / count, sum[2] / count] : [255, 255, 255];
}

/**
 * Takes the Arabic diacritics out of a line's picture so the reader, which was taught on text without
 * them and drops letters around them, can read the letters. A mark is a small blob wholly above or
 * below the row of the line with the most ink (the baseline stroke, which every letter body touches)
 * whose shape is not a dot's (see `isMark`) and that is not half of a quotation mark. The marks are painted in the colour of the paper next
 * to them in a copy of the line; the page is not changed. Null when the line holds no ink.
 * O(box pixels).
 */
export function withoutArabicMarks(image: OcrImage, box: OcrBox): UnmarkedLine | null {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const width = Math.min(image.width, Math.ceil(box.x + box.width)) - x0;
  const height = Math.min(image.height, Math.ceil(box.y + box.height)) - y0;
  if (width < 1 || height < 1) return null;
  const rgba = new Uint8Array(width * height * 4);
  const gray = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    const from = ((y0 + y) * image.width + x0) * 4;
    rgba.set(image.data.subarray(from, from + width * 4), y * width * 4);
    for (let x = 0; x < width; x++) {
      const p = (y * width + x) * 4;
      gray[y * width + x] = (rgba[p] * 77 + rgba[p + 1] * 150 + rgba[p + 2] * 29) >> 8;
    }
  }
  const level = inkThreshold({ width, height, data: gray });
  const ink = new Uint8Array(width * height);
  const rows = new Uint32Array(height);
  let top = height;
  let bottom = -1;
  for (let at = 0; at < gray.length; at++) {
    if (gray[at] > level) continue;
    ink[at] = 1;
    const y = Math.floor(at / width);
    rows[y]++;
    top = Math.min(top, y);
    bottom = Math.max(bottom, y);
  }
  if (bottom < top) return null;
  let baseline = top;
  for (let y = top; y <= bottom; y++) if (rows[y] > rows[baseline]) baseline = y;
  const textHeight = bottom - top + 1;
  let found = 0;
  const candidates = blobsOf(ink, width, height).filter(
    blob =>
      blob.pixels.length >= MARK_MIN_PIXELS &&
      !(blob.top <= baseline && blob.bottom >= baseline) &&
      blob.bottom - blob.top + 1 <= textHeight * MARK_MAX_HEIGHT &&
      blob.right - blob.left + 1 <= textHeight * MARK_MAX_WIDTH,
  );
  const quotes = quotationHalves(candidates, width);
  for (const blob of candidates) {
    if (quotes.has(blob) || !isMark(blob, width)) continue;
    const [r, g, b] = paperAround(blob, rgba, ink, width, height);
    for (const at of blob.pixels) {
      rgba[at * 4] = r;
      rgba[at * 4 + 1] = g;
      rgba[at * 4 + 2] = b;
      ink[at] = 0;
    }
    found++;
  }
  return { image: { width, height, data: rgba }, x: x0, y: y0, box: trimmed(ink, width, height, box.x - x0, box.width), found };
}
