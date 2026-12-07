import type { OcrBox } from '../models/ocr-box.model';
import type { OcrInkMask } from '../models/ocr-ink-mask.model';

/** A copy of the mask with everything outside the region cleared. Linear in the mask size. */
export function maskWithinRegion(mask: OcrInkMask, region: OcrBox): OcrInkMask {
  const { width, height, data } = mask;
  const out = new Uint8Array(data.length);
  const x0 = Math.max(0, region.x);
  const x1 = Math.min(width, region.x + region.width);
  for (let y = Math.max(0, region.y); y < Math.min(height, region.y + region.height); y++) {
    const row = y * width;
    out.set(data.subarray(row + x0, row + x1), row + x0);
  }
  return { width, height, data: out };
}
