import { InjectionToken } from '@angular/core';
import { canvasBytes, releaseCanvas } from '../image-tools/canvas-blob.util';
import { PictureSource } from '../../enums/image-tools-picture-source.enum';
import type { ImageCropper } from '../../types/page-images.types';

const JPEG_QUALITY = 0.92;

/** Cuts with the browser: the picture decoded, the area drawn on a canvas, written in the same format. */
export const BROWSER_IMAGE_CROPPER: ImageCropper = {
  async crop(file, area) {
    const bitmap = await createImageBitmap(new Blob([file.bytes as BlobPart], { type: file.mime }), {
      imageOrientation: 'none',
    }).catch(() => null);
    if (!bitmap) return null;
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, area.width);
    canvas.height = Math.max(1, area.height);
    try {
      const context = canvas.getContext('2d');
      if (!context) return null;
      context.drawImage(
        bitmap,
        area.x,
        area.y,
        area.width,
        area.height,
        0,
        0,
        canvas.width,
        canvas.height
      );
      const jpeg = file.mime === 'image/jpeg';
      const bytes = await canvasBytes(
        canvas,
        jpeg ? 'image/jpeg' : 'image/png',
        jpeg ? JPEG_QUALITY : undefined
      );
      return bytes ? { bytes, source: jpeg ? PictureSource.Jpeg : PictureSource.Png } : null;
    } finally {
      bitmap.close();
      releaseCanvas(canvas);
    }
  },
};

export const PAGE_IMAGE_CROPPER = new InjectionToken<ImageCropper>('PAGE_IMAGE_CROPPER', {
  providedIn: 'root',
  factory: () => BROWSER_IMAGE_CROPPER,
});
