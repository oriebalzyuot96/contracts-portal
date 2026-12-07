import type { OcrImage } from '../models/ocr-image.model';

/** The picture shrunk, by nearest pixel, so its longest side is at most `side`; the same picture when it already fits. */
export function fitSide(image: OcrImage, side: number): OcrImage {
  const scale = Math.min(1, side / Math.max(image.width, image.height));
  if (scale === 1) return image;
  const width = Math.max(1, Math.round(image.width * scale));
  const height = Math.max(1, Math.round(image.height * scale));
  const data = new Uint8ClampedArray(width * height * 4);
  for (let y = 0; y < height; y++) {
    const sourceRow = Math.min(image.height - 1, Math.floor(y / scale)) * image.width;
    for (let x = 0; x < width; x++) {
      const from = (sourceRow + Math.min(image.width - 1, Math.floor(x / scale))) * 4;
      data.set(image.data.subarray(from, from + 4), (y * width + x) * 4);
    }
  }
  return { width, height, data };
}
