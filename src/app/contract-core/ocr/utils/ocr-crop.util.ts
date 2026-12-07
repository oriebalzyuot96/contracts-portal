import { CROP_MIN_SIDE } from '../constants/ocr-crop.constants';
import type { OcrFrame } from '../models/ocr-frame.model';
import type { OcrImage } from '../models/ocr-image.model';

const clamp = (value: number): number => Math.min(1, Math.max(0, value));

/** The frame between two corners given as shares of the picture, whichever way the drag went, kept inside the picture. */
export function frameBetween(ax: number, ay: number, bx: number, by: number): OcrFrame {
  const left = clamp(Math.min(ax, bx));
  const top = clamp(Math.min(ay, by));
  return { left, top, width: clamp(Math.max(ax, bx)) - left, height: clamp(Math.max(ay, by)) - top };
}

/**
 * The selected part of a picture as a picture of its own, so only that part is read. The picture
 * itself comes back when nothing is selected or the part is too small to hold text. O(part pixels).
 */
export function cropImage(image: OcrImage, frame: OcrFrame | null): OcrImage {
  if (!frame) return image;
  const x = Math.floor(clamp(frame.left) * image.width);
  const y = Math.floor(clamp(frame.top) * image.height);
  const width = Math.min(image.width - x, Math.ceil(frame.width * image.width));
  const height = Math.min(image.height - y, Math.ceil(frame.height * image.height));
  if (width < CROP_MIN_SIDE || height < CROP_MIN_SIDE) return image;
  const data = new Uint8ClampedArray(width * height * 4);
  for (let row = 0; row < height; row++) {
    const from = ((y + row) * image.width + x) * 4;
    data.set(image.data.subarray(from, from + width * 4), row * width * 4);
  }
  return { width, height, data };
}
