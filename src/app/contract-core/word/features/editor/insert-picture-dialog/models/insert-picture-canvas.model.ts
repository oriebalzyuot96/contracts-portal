import { PictureEdit, Size } from './index';

/** The browser drawing the Insert Picture dialog needs; a token so specs can stand in for the canvas. */
export interface PictureCanvas {
  decode(file: Blob): Promise<ImageBitmap>;
  /** True when some pixel is not fully opaque; true as well when the canvas cannot tell. */
  hasAlpha(bitmap: ImageBitmap): boolean;
  /** Draws the bitmap turned, flipped, cropped, adjusted and scaled to `raster` pixels, and encodes it. */
  render(bitmap: ImageBitmap, edit: PictureEdit, raster: Size, type: string): Promise<Blob>;
}
