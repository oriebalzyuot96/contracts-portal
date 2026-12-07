import { BAND_JOIN_GAP, BAND_MIN_PAD, BAND_PAD } from '../constants/ocr-line-band.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrImage } from '../models/ocr-image.model';
import { inkThreshold } from './ocr-skew.util';

/** Dark pixels in each row of the box, by the box's own Otsu level. O(box pixels). */
function rowInk(image: OcrImage, x0: number, y0: number, width: number, height: number): Uint32Array {
  const gray = new Uint8Array(width * height);
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const p = ((y0 + y) * image.width + x0 + x) * 4;
      gray[y * width + x] = (image.data[p] * 77 + image.data[p + 1] * 150 + image.data[p + 2] * 29) >> 8;
    }
  }
  const level = inkThreshold({ width, height, data: gray });
  const rows = new Uint32Array(height);
  for (let at = 0; at < gray.length; at++) if (gray[at] <= level) rows[Math.floor(at / width)]++;
  return rows;
}

/**
 * The line's box cut down to the band of rows its text fills, with a small margin. The detector's
 * boxes are far taller than the text and can take in the edge of the line above or below or of a
 * frame, which the reader then tries to read. The band starts from the run of inked rows that holds
 * the most ink and grows over any further run whose gap to it is small next to the band's height
 * (marks and dots above and below the letters join it); ink beyond a wider gap is left out. The box
 * only ever shrinks. O(box pixels).
 */
export function lineBand(image: OcrImage, box: OcrBox): OcrBox {
  const x0 = Math.max(0, Math.floor(box.x));
  const y0 = Math.max(0, Math.floor(box.y));
  const width = Math.min(image.width, Math.ceil(box.x + box.width)) - x0;
  const height = Math.min(image.height, Math.ceil(box.y + box.height)) - y0;
  if (width < 1 || height < 1) return box;
  const rows = rowInk(image, x0, y0, width, height);
  let top = -1;
  let bottom = -1;
  let heaviest = 0;
  for (let y = 0; y <= height; y++) {
    if (y < height && !rows[y]) continue;
    let end = y;
    let mass = 0;
    while (end < height && rows[end]) mass += rows[end++];
    if (mass > heaviest) {
      heaviest = mass;
      top = y;
      bottom = end - 1;
    }
    y = end;
  }
  if (top < 0) return box;
  for (let grown = true; grown; ) {
    grown = false;
    const reach = (bottom - top + 1) * BAND_JOIN_GAP;
    let up = top - 1;
    while (up >= 0 && !rows[up]) up--;
    if (up >= 0 && top - 1 - up <= reach) {
      top = up;
      while (top > 0 && rows[top - 1]) top--;
      grown = true;
    }
    let down = bottom + 1;
    while (down < height && !rows[down]) down++;
    if (down < height && down - bottom - 1 <= reach) {
      bottom = down;
      while (bottom < height - 1 && rows[bottom + 1]) bottom++;
      grown = true;
    }
  }
  const pad = Math.max(BAND_MIN_PAD, Math.round((bottom - top + 1) * BAND_PAD));
  const first = Math.max(box.y, y0 + top - pad);
  const last = Math.min(box.y + box.height, y0 + bottom + 1 + pad);
  return last - first >= box.height ? box : { x: box.x, y: first, width: box.width, height: last - first };
}
