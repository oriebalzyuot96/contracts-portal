import { InjectionToken } from '@angular/core';
import { adjustPixels, filterCss, orientedSize, orientTransform } from './insert-picture.util';
import { DEFAULT_QUALITY } from './constants/insert-picture.constants';
import type { PictureCanvas } from './models/insert-picture-canvas.model';

/** Edge of the sample a picture is scaled into when checking it for transparent pixels. */
const ALPHA_SAMPLE = 64;

function canvas(w: number, h: number): HTMLCanvasElement {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return c;
}

export const browserPictureCanvas: PictureCanvas = {
  decode: (file) => createImageBitmap(file),

  hasAlpha(bitmap) {
    const c = canvas(ALPHA_SAMPLE, ALPHA_SAMPLE);
    const ctx = c.getContext('2d', { willReadFrequently: true });
    if (!ctx) return true;
    ctx.drawImage(bitmap, 0, 0, ALPHA_SAMPLE, ALPHA_SAMPLE);
    const data = ctx.getImageData(0, 0, ALPHA_SAMPLE, ALPHA_SAMPLE).data;
    for (let i = 3; i < data.length; i += 4) if (data[i] < 255) return true;
    return false;
  },

  async render(bitmap, edit, raster, type) {
    const source = { w: bitmap.width, h: bitmap.height };
    const o = orientedSize(source.w, source.h, edit.turn);
    const turned = canvas(o.w, o.h);
    const tctx = turned.getContext('2d');
    if (!tctx) throw new Error('canvas');
    tctx.setTransform(...orientTransform(source, edit.turn, edit.flipH, edit.flipV));
    tctx.drawImage(bitmap, 0, 0);

    const out = canvas(raster.w, raster.h);
    const ctx = out.getContext('2d', { willReadFrequently: true });
    if (!ctx) throw new Error('canvas');
    if (type === 'image/jpeg') {
      // JPEG has no transparency: transparent pixels become paper white instead of black.
      ctx.fillStyle = '#fff';
      ctx.fillRect(0, 0, raster.w, raster.h);
    }
    const css = filterCss(edit.adjust);
    ctx.filter = css;
    // Safari's canvas ignores `filter`; the same formulas then run on the pixels.
    const filtered = css === 'none' || ctx.filter === css;
    ctx.imageSmoothingQuality = 'high';
    const c = edit.crop;
    ctx.drawImage(turned, c.x * o.w, c.y * o.h, c.w * o.w, c.h * o.h, 0, 0, raster.w, raster.h);
    ctx.filter = 'none';
    if (!filtered) {
      const img = ctx.getImageData(0, 0, raster.w, raster.h);
      adjustPixels(img.data, edit.adjust);
      ctx.putImageData(img, 0, 0);
    }
    turned.width = turned.height = 0;
    const blob = await new Promise<Blob | null>((resolve) => out.toBlob(resolve, type, edit.quality ?? DEFAULT_QUALITY));
    if (!blob) throw new Error('encode');
    return blob;
  },
};

export const PICTURE_CANVAS = new InjectionToken<PictureCanvas>('PICTURE_CANVAS', { factory: () => browserPictureCanvas });
