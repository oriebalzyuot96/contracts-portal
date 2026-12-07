import type { OcrShapeKind } from '../enums/ocr-shape-kind.enum';
import type { OcrBox } from './ocr-box.model';
import type { OcrPoint } from './ocr-point.model';

export interface OcrShape {
  readonly kind: OcrShapeKind;
  readonly box: OcrBox;
  /** Corner points of a polygon, or the two ends of a line (the arrow head is at the second). */
  readonly points: readonly OcrPoint[];
  /** The fill as 0xRRGGBB, or null for an outline. */
  readonly fill: number | null;
  readonly stroke: number;
  readonly strokeWidth: number;
}
