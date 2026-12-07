import type { OcrImage } from '../../../../../../ocr/models/ocr-image.model';
import type { OcrPictureSize } from '../models/ocr-picture-size.model';

/** The canvas size for a picture: its own size, or scaled down to `maxWidth` with the same proportions. */
export function previewCanvasSize(image: OcrPictureSize, maxWidth: number): OcrPictureSize {
  if (!(image.width > 0) || !(image.height > 0)) return { width: 0, height: 0 };
  const scale = Math.min(1, maxWidth / image.width);
  return { width: Math.max(1, Math.round(image.width * scale)), height: Math.max(1, Math.round(image.height * scale)) };
}

/**
 * Draws the picture into the canvas, scaled to at most `maxWidth`. The pixels go through a
 * temporary canvas of the picture's full size, which is emptied afterwards so its memory is given
 * back at once. No picture, or pixels that do not match the stated size, leave an empty canvas.
 */
export function paintPreview(canvas: HTMLCanvasElement, image: OcrImage | null, maxWidth: number): void {
  const size = image && image.data.length === image.width * image.height * 4 ? previewCanvasSize(image, maxWidth) : { width: 0, height: 0 };
  canvas.width = size.width;
  canvas.height = size.height;
  if (!image || !size.width) return;
  const target = canvas.getContext('2d');
  const full = canvas.ownerDocument.createElement('canvas');
  full.width = image.width;
  full.height = image.height;
  const source = full.getContext('2d');
  if (target && source) {
    const pixels = new Uint8ClampedArray(image.data.buffer, image.data.byteOffset, image.data.byteLength);
    source.putImageData(new ImageData(pixels as Uint8ClampedArray<ArrayBuffer>, image.width, image.height), 0, 0);
    target.imageSmoothingQuality = 'high';
    target.drawImage(full, 0, 0, size.width, size.height);
  }
  full.width = 0;
  full.height = 0;
}
