import type { OcrImageFormat } from '../enums/ocr-image-format.enum';

/** What the first bytes of a picture file say about it, without decoding it. */
export interface OcrImageInfo {
  readonly format: OcrImageFormat;
  readonly width: number;
  readonly height: number;
}
