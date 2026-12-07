import type { PdfRef } from '../objects';

/** How an embedded picture is kept in the file, which decides what saving it takes. */
export enum EmbeddedImageKind {
  /** A JPEG stream: saved as it is. */
  Jpeg = 'jpeg',
  /** Samples (Flate, LZW, ...) in a colour space this reader understands: saved as a PNG. */
  Samples = 'samples',
  /** A codec or colour space the reader cannot turn into a file. */
  Unsupported = 'unsupported',
}

export interface EmbeddedImage {
  /** Stable within one listing. */
  readonly id: string;
  readonly ref: PdfRef;
  readonly width: number;
  readonly height: number;
  readonly kind: EmbeddedImageKind;
  /** The file format it is saved as. */
  readonly format: 'jpeg' | 'png';
  /** Bytes the picture takes in the PDF. */
  readonly storedBytes: number;
  /** Pages (0-based) that draw the picture, in order. */
  readonly pages: readonly number[];
  readonly hasSoftMask: boolean;
}

export interface EmbeddedImageListing {
  /** Pictures that can be saved, in page order. */
  readonly images: readonly EmbeddedImage[];
  /** Pictures found but not listed: stencil masks and codecs or colour spaces not supported. */
  readonly skipped: number;
  /** The listing stopped at the limit; more pictures exist. */
  readonly truncated: boolean;
}

export interface ExtractedImageFile {
  readonly bytes: Uint8Array;
  readonly mime: 'image/jpeg' | 'image/png';
  readonly extension: 'jpg' | 'png';
  readonly width: number;
  readonly height: number;
}
