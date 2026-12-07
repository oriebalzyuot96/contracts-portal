import type { OcrPoint } from './ocr-point.model';

/** The closest place on the border of a box to a point. */
export interface OcrEdgeHit {
  readonly distance: number;
  readonly point: OcrPoint;
}
