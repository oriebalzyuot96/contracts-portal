import { InjectionToken } from '@angular/core';
import { ImageFormat } from '@contract-core/pdf-library/tools/image-pages';
import { canvasBytes, releaseCanvas } from '../features/image-tools/canvas-blob.util';
import type { PictureEncoder, ReencodedPicture, ReencodeRequest } from '../types/image-tools.types';

/**
 * Redraws a picture with the browser: its camera orientation applied (the decoder does that), reduced
 * to the size limit, and written as a PNG when any pixel is see-through, else as a JPEG.
 */
export const BROWSER_PICTURE_ENCODER: PictureEncoder = {
  async reencode(bytes: Uint8Array, request: ReencodeRequest): Promise<ReencodedPicture | null> {
    const bitmap = await createImageBitmap(new Blob([bytes as BlobPart]), {
      imageOrientation: 'from-image',
    }).catch(() => null);
    if (!bitmap) return null;
    const scale = Math.min(1, request.maxSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    try {
      const context = canvas.getContext('2d', { willReadFrequently: true });
      if (!context) return null;
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      const pixels = context.getImageData(0, 0, canvas.width, canvas.height).data;
      let transparent = false;
      for (let at = 3; at < pixels.length; at += 4) {
        if (pixels[at] < 255) {
          transparent = true;
          break;
        }
      }
      const format = transparent ? ImageFormat.Png : ImageFormat.Jpeg;
      const encoded = await canvasBytes(
        canvas,
        transparent ? 'image/png' : 'image/jpeg',
        request.quality
      );
      return encoded
        ? {
            bytes: encoded,
            format,
            width: canvas.width,
            height: canvas.height,
            reduced: scale < 1,
          }
        : null;
    } finally {
      bitmap.close();
      releaseCanvas(canvas);
    }
  },
};

export const PICTURE_ENCODER = new InjectionToken<PictureEncoder>('PICTURE_ENCODER', {
  providedIn: 'root',
  factory: () => BROWSER_PICTURE_ENCODER,
});
