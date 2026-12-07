import type { OcrBox } from '../models/ocr-box.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrLine } from '../models/ocr-line.model';

/**
 * Ink in the line that no word box covers: a digit or a letter the reader skipped, sitting in a gap.
 * At most four gaps, each at least three columns wide. O(line pixels).
 */
export function uncoveredInk(image: OcrImage, line: OcrLine): OcrBox[] {
  const box = line.box;
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const width = Math.min(image.width, Math.ceil(box.x + box.width)) - x0;
  const height = Math.min(image.height, Math.ceil(box.y + box.height)) - y0;
  if (width < 4 || height < 4) return [];
  const columns = new Uint16Array(width);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (image.data[((y0 + y) * image.width + x0 + x) * 4] < 160) columns[x]++;
    }
  }
  const covered = new Uint8Array(width);
  for (const word of line.words) {
    const from = Math.max(0, Math.floor(word.box.x - x0) - 1);
    const to = Math.min(width, Math.ceil(word.box.x + word.box.width - x0) + 1);
    for (let x = from; x < to; x++) covered[x] = 1;
  }
  const gaps: OcrBox[] = [];
  let start = -1;
  for (let x = 0; x <= width; x++) {
    const ink = x < width && columns[x] > 2 && !covered[x];
    if (ink && start < 0) start = x;
    if (!ink && start >= 0) {
      if (x - start >= 3 && gaps.length < 4) gaps.push({ x: x0 + start, y: box.y, width: x - start, height: box.height });
      start = -1;
    }
  }
  return gaps;
}
