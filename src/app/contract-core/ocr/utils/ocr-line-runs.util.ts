import type { OcrInkMask } from '../models/ocr-ink-mask.model';

/**
 * Keeps only the ink that lies in horizontal runs of at least `minLength` pixels: an opening with a
 * one-pixel-high bar, in one pass over the mask.
 */
export function horizontalRuns(mask: OcrInkMask, minLength: number): OcrInkMask {
  const { width, height, data } = mask;
  const out = new Uint8Array(data.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let start = -1;
    for (let x = 0; x <= width; x++) {
      const on = x < width && data[row + x] === 1;
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        if (x - start >= minLength) out.fill(1, row + start, row + x);
        start = -1;
      }
    }
  }
  return { width, height, data: out };
}

/** The same for vertical runs. */
export function verticalRuns(mask: OcrInkMask, minLength: number): OcrInkMask {
  const { width, height, data } = mask;
  const out = new Uint8Array(data.length);
  for (let x = 0; x < width; x++) {
    let start = -1;
    for (let y = 0; y <= height; y++) {
      const on = y < height && data[y * width + x] === 1;
      if (on && start < 0) start = y;
      if (!on && start >= 0) {
        if (y - start >= minLength) for (let k = start; k < y; k++) out[k * width + x] = 1;
        start = -1;
      }
    }
  }
  return { width, height, data: out };
}

/** The union of two masks of the same size. */
export function unionMasks(a: OcrInkMask, b: OcrInkMask): OcrInkMask {
  const data = new Uint8Array(a.data.length);
  for (let i = 0; i < data.length; i++) data[i] = a.data[i] | b.data[i];
  return { width: a.width, height: a.height, data };
}

/** Fills gaps of at most `gap` pixels between ink pixels along each row: joins dotted or dashed horizontal rules. */
export function closeAlongRows(mask: OcrInkMask, gap: number): OcrInkMask {
  const { width, height, data } = mask;
  const out = data.slice();
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let last = -1;
    for (let x = 0; x < width; x++) {
      if (!data[row + x]) continue;
      if (last >= 0 && x - last - 1 <= gap && x - last > 1) out.fill(1, row + last, row + x);
      last = x;
    }
  }
  return { width, height, data: out };
}

/** The same along each column, for dotted vertical rules. */
export function closeAlongColumns(mask: OcrInkMask, gap: number): OcrInkMask {
  const { width, height, data } = mask;
  const out = data.slice();
  for (let x = 0; x < width; x++) {
    let last = -1;
    for (let y = 0; y < height; y++) {
      if (!data[y * width + x]) continue;
      if (last >= 0 && y - last - 1 <= gap && y - last > 1) for (let k = last; k < y; k++) out[k * width + x] = 1;
      last = y;
    }
  }
  return { width, height, data: out };
}
