import type { OcrPoint } from './ocr-point.model';

/** The four corners of a page in a photo: top-left, top-right, bottom-right, bottom-left. */
export interface OcrQuad {
  readonly topLeft: OcrPoint;
  readonly topRight: OcrPoint;
  readonly bottomRight: OcrPoint;
  readonly bottomLeft: OcrPoint;
}
