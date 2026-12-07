import type { OcrBox } from '../../../../../../ocr/models/ocr-box.model';
import type { OcrPictureSize } from '../models/ocr-picture-size.model';
import type { OcrRegionFrame } from '../models/ocr-region-frame.model';

function percent(value: number, whole: number): number {
  return Math.min(100, Math.max(0, (value / whole) * 100));
}

/**
 * Turns a part's box, in pixels of the picture, into percent of the picture, so the box keeps its
 * place at any shown size. The part of a box that lies outside the picture is cut off; a picture
 * with no size gives an empty frame.
 */
export function regionFrame(box: OcrBox, size: OcrPictureSize): OcrRegionFrame {
  if (!(size.width > 0) || !(size.height > 0)) return { left: 0, top: 0, width: 0, height: 0 };
  const left = percent(box.x, size.width);
  const top = percent(box.y, size.height);
  return {
    left,
    top,
    width: percent(box.x + box.width, size.width) - left,
    height: percent(box.y + box.height, size.height) - top,
  };
}
