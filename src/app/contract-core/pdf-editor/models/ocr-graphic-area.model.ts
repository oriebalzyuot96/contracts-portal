import type { OcrBox } from '../../ocr/models/ocr-box.model';

/** A chart found on a page: where it is, and whether it is a pie or donut (whose wedge numbers are marks, not text). */
export interface OcrGraphicArea {
  readonly box: OcrBox;
  readonly wedges: boolean;
}
