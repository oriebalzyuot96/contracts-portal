import { DARK_GROUND_SHARE } from '../constants/ocr-light-on-dark.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrLineCopy } from '../models/ocr-line-copy.model';
import { inkThreshold } from './ocr-skew.util';

/** The light pixels joined to the box edge: the page around a round badge or a pill, not its text. O(box pixels). */
function lightAtEdge(gray: Uint8Array, width: number, height: number, level: number): Uint8Array {
  const outside = new Uint8Array(gray.length);
  const queue: number[] = [];
  const visit = (at: number): void => {
    if (outside[at] || gray[at] <= level) return;
    outside[at] = 1;
    queue.push(at);
  };
  for (let x = 0; x < width; x++) {
    visit(x);
    visit((height - 1) * width + x);
  }
  for (let y = 0; y < height; y++) {
    visit(y * width);
    visit(y * width + width - 1);
  }
  while (queue.length) {
    const at = queue.pop() as number;
    const x = at % width;
    if (x > 0) visit(at - 1);
    if (x < width - 1) visit(at + 1);
    if (at >= width) visit(at - width);
    if (at < width * (height - 1)) visit(at + width);
  }
  return outside;
}

/**
 * A copy of the line's picture in grey, turned over and stretched to the full range, when it holds
 * light text on a dark ground (most of its pixels are dark), since the reader only knows dark text
 * on paper; the page around the dark ground stays white. Null for ordinary dark text. O(box pixels).
 */
export function lightOnDark(image: OcrImage, box: OcrBox): OcrLineCopy | null {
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
  let dark = 0;
  for (const value of gray) if (value <= level) dark++;
  if (dark <= gray.length * DARK_GROUND_SHARE) return null;
  let low = 255;
  let high = 0;
  for (const value of gray) {
    low = Math.min(low, value);
    high = Math.max(high, value);
  }
  const scale = 255 / Math.max(1, high - low);
  const outside = lightAtEdge(gray, width, height, level);
  const data = new Uint8ClampedArray(width * height * 4);
  for (let at = 0; at < gray.length; at++) {
    const value = outside[at] ? 255 : (high - gray[at]) * scale;
    data.fill(value, at * 4, at * 4 + 3);
    data[at * 4 + 3] = 255;
  }
  return { image: { width, height, data }, x: x0, y: y0, box: { x: box.x - x0, y: box.y - y0, width: box.width, height: box.height } };
}
