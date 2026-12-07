import { InjectionToken } from '@angular/core';
import { rasterizeToPng } from './image-raster.util';

/** Turns a WebP, SVG, GIF or BMP picture into PNG bytes; a spec provides a stand-in for the canvas. */
export const STAMP_IMAGE_RASTERIZER = new InjectionToken<
  (bytes: Uint8Array) => Promise<Uint8Array | null>
>('STAMP_IMAGE_RASTERIZER', { providedIn: 'root', factory: () => rasterizeToPng });
