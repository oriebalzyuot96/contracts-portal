import { MAX_SIDE } from '../constants/ocr-image-source.constants';
import type { OcrImage } from '../models/ocr-image.model';
import { OcrImageFormat } from '../enums/ocr-image-format.enum';
import { fitSide } from './ocr-fit-side.util';
import { validateImageBytes } from './ocr-image-validate.util';
import { decodeTiff } from './ocr-tiff-decode.util';

/**
 * Reads a picture file into pixels the reader can use. The bytes are checked first (format by
 * signature, size, pixel count), and the browser applies the photo's EXIF rotation while decoding.
 * Throws OcrImageRejectedError for a file that must not be decoded; null when the browser cannot
 * decode it. The bitmap and canvas are released before returning.
 */
export async function imageFromBlob(blob: Blob): Promise<OcrImage | null> {
  const bytes = new Uint8Array(await blob.arrayBuffer());
  const info = validateImageBytes(bytes);
  if (info.format === OcrImageFormat.Tiff) {
    const tiff = decodeTiff(bytes);
    return tiff ? fitSide(tiff, MAX_SIDE) : null;
  }
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image' });
  } catch {
    return null;
  }
  try {
    const scale = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
    const width = Math.max(1, Math.round(bitmap.width * scale));
    const height = Math.max(1, Math.round(bitmap.height * scale));
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (!context) return null;
    context.fillStyle = '#ffffff';
    context.fillRect(0, 0, width, height);
    context.drawImage(bitmap, 0, 0, width, height);
    const pixels = context.getImageData(0, 0, width, height);
    canvas.width = 0;
    canvas.height = 0;
    return { width, height, data: pixels.data };
  } finally {
    bitmap.close();
  }
}
