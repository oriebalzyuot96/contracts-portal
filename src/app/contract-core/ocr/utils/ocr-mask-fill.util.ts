import type { OcrBox } from '../models/ocr-box.model';
import type { OcrInkMask } from '../models/ocr-ink-mask.model';

/** The share of a box's pixels that are set in the mask. Linear in the box area. */
export function filledShare(mask: OcrInkMask, box: OcrBox): number {
  let count = 0;
  for (let y = box.y; y < box.y + box.height; y++) {
    for (let x = box.x; x < box.x + box.width; x++) count += mask.data[y * mask.width + x];
  }
  return count / (box.width * box.height);
}
