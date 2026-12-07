/**
 * Turns picture bytes the browser cannot show (EMF, WMF, TIFF) into a PNG. Runs in the render worker,
 * or on the main thread when workers are unavailable.
 */
import { isEmf, playEmf } from './emf';
import { decodeTiff, isTiff } from './tiff';
import { isWmf, playWmf } from './wmf';

/** Longest side of a rendered metafile, in canvas pixels. */
const MAX_SIDE = 2400;

function canvasFor(widthPx: number, heightPx: number): OffscreenCanvas {
  // Box sizes come from the document; NaN, Infinity or huge values fall back to the limit.
  const w = (Number.isFinite(widthPx) ? Math.min(Math.max(widthPx, 1), MAX_SIDE) : 1) * 2;
  const h = (Number.isFinite(heightPx) ? Math.min(Math.max(heightPx, 1), MAX_SIDE) : 1) * 2;
  const s = Math.min(1, MAX_SIDE / Math.max(w, h));
  return new OffscreenCanvas(Math.max(1, Math.round(w * s)), Math.max(1, Math.round(h * s)));
}

/** Renders the picture at about twice its box size; null when the format is unknown or broken. */
export async function renderPicture(bytes: Uint8Array, widthPx: number, heightPx: number): Promise<Blob | null> {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (isEmf(view) || isWmf(view)) {
    const canvas = canvasFor(widthPx, heightPx);
    const drew = isEmf(view) ? playEmf(bytes, canvas) : playWmf(bytes, canvas);
    return drew ? canvas.convertToBlob({ type: 'image/png' }) : null;
  }
  if (isTiff(bytes)) {
    const raster = await decodeTiff(bytes);
    if (!raster) return null;
    const image = new ImageData(raster.data as Uint8ClampedArray<ArrayBuffer>, raster.width, raster.height);
    const box = canvasFor(widthPx, heightPx);
    const fits = raster.width <= box.width && raster.height <= box.height;
    if (fits || typeof createImageBitmap !== 'function') {
      const full = new OffscreenCanvas(raster.width, raster.height);
      full.getContext('2d')!.putImageData(image, 0, 0);
      if (fits) return full.convertToBlob({ type: 'image/png' });
      const ctx = box.getContext('2d')!;
      ctx.imageSmoothingQuality = 'high';
      ctx.drawImage(full, 0, 0, box.width, box.height);
      return box.convertToBlob({ type: 'image/png' });
    }
    // Large scans are scaled down to the box so the page does not hold a huge bitmap.
    const bitmap = await createImageBitmap(image, {
      resizeWidth: box.width,
      resizeHeight: box.height,
      resizeQuality: 'high',
    });
    box.getContext('2d')!.drawImage(bitmap, 0, 0);
    bitmap.close();
    return box.convertToBlob({ type: 'image/png' });
  }
  return null;
}
