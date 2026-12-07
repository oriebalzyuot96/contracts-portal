import type { OcrBox } from '../models/ocr-box.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrLine } from '../models/ocr-line.model';

const ARABIC_ONE = /^[\u0621-\u064A]$/;

/** A one-letter Arabic badge reading, or null. */
export function badgeLetter(text: string): string | null {
  const token = text.trim();
  return ARABIC_ONE.test(token) ? token : null;
}

/**
 * The dark pill just to the right of an answer line. Columns are scanned until a dark run is found,
 * so the white gap between the answer and the badge is not part of the box.
 */
const grayAt = (image: OcrImage, x: number, y: number): number => {
  const p = (y * image.width + x) * 4;
  return (image.data[p] * 77 + image.data[p + 1] * 150 + image.data[p + 2] * 29) >> 8;
};

export function badgeBoxBeside(image: OcrImage, line: OcrBox): OcrBox | null {
  const y0 = Math.max(0, Math.floor(line.y));
  const y1 = Math.min(image.height, Math.ceil(line.y + line.height));
  if (y1 - y0 < 8) return null;
  const x0 = Math.min(image.width - 1, Math.floor(line.x + line.width + line.height * 0.1));
  const x1 = Math.min(image.width, x0 + Math.ceil(line.height * 3));
  if (x1 - x0 < 8) return null;
  let runStart = -1;
  let runEnd = -1;
  let darkRun = 0;
  let gap = 0;
  const rows = y1 - y0;
  const letterGap = Math.max(8, Math.round(rows * 0.7));
  for (let x = x0; x < x1; x++) {
    let dark = 0;
    for (let y = y0; y < y1; y++) if (grayAt(image, x, y) < 90) dark++;
    if (dark > rows * 0.4) {
      if (runStart < 0) runStart = x;
      runEnd = x;
      darkRun++;
      gap = 0;
    } else if (runStart >= 0) {
      gap++;
      if (gap > letterGap && darkRun > 4) break;
    }
  }
  if (runStart < 0 || runEnd - runStart < 6) return null;
  let top = -1;
  let bottom = -1;
  const cols = runEnd - runStart + 1;
  for (let y = y0; y < y1; y++) {
    let dark = 0;
    for (let x = runStart; x <= runEnd; x++) if (grayAt(image, x, y) < 90) dark++;
    if (dark > cols * 0.4) {
      if (top < 0) top = y;
      bottom = y;
    }
  }
  if (top < 0 || bottom - top < 6) return null;
  const pad = 2;
  const y = Math.max(0, top - pad);
  return {
    x: Math.max(0, runStart - pad),
    y,
    width: Math.min(image.width, runEnd + 1 + pad) - Math.max(0, runStart - pad),
    height: Math.min(image.height, bottom + 1 + pad) - y,
  };
}

interface Glyph {
  readonly n: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** The light letter on a dark pill, when it is one of أ ب ج د. The line reader misses these. */
export function badgeGlyph(image: OcrImage, box: OcrBox): string | null {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const width = Math.min(image.width, Math.ceil(box.x + box.width)) - x0;
  const height = Math.min(image.height, Math.ceil(box.y + box.height)) - y0;
  if (width < 8 || height < 8) return null;
  const light = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) light[y * width + x] = grayAt(image, x0 + x, y0 + y) > 180 ? 1 : 0;
  }
  const seen = new Uint8Array(light.length);
  const parts: Glyph[] = [];
  for (let start = 0; start < light.length; start++) {
    if (!light[start] || seen[start]) continue;
    const stack = [start];
    seen[start] = 1;
    let count = 0;
    let left = width;
    let right = 0;
    let top = height;
    let bottom = 0;
    let edge = false;
    while (stack.length) {
      const at = stack.pop() as number;
      count++;
      const x = at % width;
      const y = Math.floor(at / width);
      if (x === 0 || x === width - 1) edge = true;
      left = Math.min(left, x);
      right = Math.max(right, x);
      top = Math.min(top, y);
      bottom = Math.max(bottom, y);
      const step = (next: number): void => {
        if (seen[next] || !light[next]) return;
        seen[next] = 1;
        stack.push(next);
      };
      if (x > 0) step(at - 1);
      if (x < width - 1) step(at + 1);
      if (y > 0) step(at - width);
      if (y < height - 1) step(at + width);
    }
    if (!edge && count >= 5) parts.push({ n: count, x: left, y: top, width: right - left + 1, height: bottom - top + 1 });
  }
  if (!parts.length) return null;
  const body = parts.reduce((best, part) => (part.n > best.n ? part : best));
  if (body.width <= 4 && body.height >= 8) return 'أ';
  const dot = parts.filter(part => part !== body && part.n < body.n).sort((a, b) => b.n - a.n)[0];
  if (!dot) return body.height <= body.width * 2 ? 'د' : null;
  const below = dot.y > body.y + body.height - 2;
  if (below && body.width > body.height) return 'ب';
  if (!below && body.height >= body.width) return 'ج';
  return null;
}

/** A one-letter badge read on the right of an answer line belongs in front of that answer. */
export function leadWithRightBadge(line: OcrLine): OcrLine {
  if (line.words.length < 2) return line;
  const last = line.words[line.words.length - 1];
  if (!badgeLetter(last.text)) return line;
  const othersLeft = Math.min(...line.words.slice(0, -1).map(word => word.box.x));
  if (last.box.x + last.box.width < othersLeft) return line;
  const words = [last, ...line.words.slice(0, -1)];
  return { ...line, words, text: words.map(word => word.text).join(' ') };
}