import { FRAME_COLUMN_HEIGHT, FRAME_COLUMN_WIDTH, INK_SIDE_PAD } from '../constants/ocr-line-band.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrLine } from '../models/ocr-line.model';
import { inkThreshold } from './ocr-skew.util';

/**
 * The left and right edge of the ink inside a line's box, with a small margin, or null when there is
 * none. Thin full-height columns at the very edge (the border of a card the line sits in) are not
 * counted. O(box pixels).
 */
function inkSpan(image: OcrImage, box: OcrBox): { left: number; right: number } | null {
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
  const frame = (x: number) => columns[x] >= height * FRAME_COLUMN_HEIGHT;
  const thin = Math.max(2, Math.round(height * FRAME_COLUMN_WIDTH));
  let left = 0;
  let right = width - 1;
  const skip = (from: number, step: number): number => {
    let x = from;
    while (x >= 0 && x < width && !columns[x]) x += step;
    let end = x;
    while (end >= 0 && end < width && frame(end)) end += step;
    return Math.abs(end - x) <= thin && end !== x ? skip(end, step) : x;
  };
  left = skip(left, 1);
  right = skip(right, -1);
  if (left >= width || right < 0 || left > right) return null;
  const pad = Math.round(height * INK_SIDE_PAD);
  return { left: x0 + Math.max(0, left - pad), right: x0 + Math.min(width, right + 1 + pad) };
}

/**
 * Tightens a line's box to the ink it holds along the row, so a text drawn from it starts and ends
 * where the scanned text did and never runs past a card's edge. The word boxes are cut to the new
 * extent. The box only ever shrinks. O(box pixels).
 */
export function fitToInk(line: OcrLine, image: OcrImage): OcrLine {
  const span = inkSpan(image, line.box);
  if (!span) return line;
  const left = Math.max(line.box.x, span.left);
  const right = Math.min(line.box.x + line.box.width, span.right);
  if (right - left < 1 || right - left >= line.box.width) return line;
  const words = line.words.map(word => {
    const from = Math.min(right - 1, Math.max(left, word.box.x));
    const to = Math.max(from + 1, Math.min(right, word.box.x + word.box.width));
    return { ...word, box: { ...word.box, x: from, width: to - from } };
  });
  return { ...line, words, box: { ...line.box, x: left, width: right - left } };
}
