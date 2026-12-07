import type { ImageColorSpace } from '../enums/image-color-space.enum';

export interface PngHeader {
  width: number;
  height: number;
  bitDepth: number;
  colorType: number;
  interlaced: boolean;
}

export interface PngInfo extends PngHeader {
  palette: Uint8Array | null;
  transparency: Uint8Array | null;
  idat: Uint8Array;
}

/** A palette colour space: RGB entries and the highest index. */
export interface IndexedColorSpace {
  indexed: Uint8Array;
  hival: number;
}

/** What the PDF image needs: samples as they go in the stream and how to read them. */
export interface PngImageData {
  width: number;
  height: number;
  colorSpace: ImageColorSpace | IndexedColorSpace;
  bitsPerComponent: number;
  /** Samples: plain (decoded) or still Flate-compressed PNG rows (`predictor` set). */
  samples: Uint8Array;
  predictor: { colors: number; columns: number } | null;
  /** 8-bit alpha, one byte per pixel, when any pixel is not fully opaque. */
  alpha: Uint8Array | null;
}

export interface JpegInfo {
  width: number;
  height: number;
  bitsPerComponent: number;
  components: number;
  colorSpace: ImageColorSpace;
  /** CMYK written by Adobe software: samples are inverted, so the image needs a Decode array. */
  invertedCmyk: boolean;
}
