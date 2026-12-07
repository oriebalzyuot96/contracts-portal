import type { TextFontLoader } from '../types/text-replace.types';

export interface FieldsWriteOptions {
  loadFont: TextFontLoader;
  /** Asked before a signed file is rewritten; false leaves the file untouched (null result). */
  confirmRewrite?: () => Promise<boolean>;
  /** Draws an SVG, WebP, GIF or BMP picture into PNG bytes; null when it cannot be drawn. */
  rasterize?: (bytes: Uint8Array) => Promise<Uint8Array | null>;
}
