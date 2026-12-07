import { ILLUMINATION_BLOCK_RATIO, ILLUMINATION_MIN_BLOCK } from '../constants/ocr-illumination.constants';
import type { OcrImage } from '../models/ocr-image.model';

/** Box blur of a grey plane through an integral image: O(pixels) whatever the radius. */
function boxBlur(gray: Uint8Array, width: number, height: number, radius: number): Float32Array {
  const stride = width + 1;
  const integral = new Float64Array(stride * (height + 1));
  for (let y = 0; y < height; y++) {
    let row = 0;
    for (let x = 0; x < width; x++) {
      row += gray[y * width + x];
      integral[(y + 1) * stride + x + 1] = integral[y * stride + x + 1] + row;
    }
  }
  const out = new Float32Array(width * height);
  for (let y = 0; y < height; y++) {
    const y0 = Math.max(0, y - radius);
    const y1 = Math.min(height, y + radius + 1);
    for (let x = 0; x < width; x++) {
      const x0 = Math.max(0, x - radius);
      const x1 = Math.min(width, x + radius + 1);
      const sum = integral[y1 * stride + x1] - integral[y0 * stride + x1] - integral[y1 * stride + x0] + integral[y0 * stride + x0];
      out[y * width + x] = sum / ((x1 - x0) * (y1 - y0));
    }
  }
  return out;
}

/**
 * Evens out uneven light on a photo of a page: every pixel is divided by the local paper
 * brightness (a wide blur of its surroundings) and stretched back to full range, so a shadow or a
 * lamp gradient no longer hides or darkens the text. Returns a new image.
 */
export function flattenIllumination(image: OcrImage): OcrImage {
  const { width, height, data } = image;
  const gray = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
  }
  const radius = Math.max(ILLUMINATION_MIN_BLOCK, Math.round(Math.max(width, height) * ILLUMINATION_BLOCK_RATIO));
  const paper = boxBlur(gray, width, height, radius);
  const out = new Uint8ClampedArray(data.length);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    const scale = 255 / Math.max(32, paper[i] * 1.08);
    out[p] = data[p] * scale;
    out[p + 1] = data[p + 1] * scale;
    out[p + 2] = data[p + 2] * scale;
    out[p + 3] = 255;
  }
  return { width, height, data: out };
}
