import type { OcrPoint } from './ocr-point.model';

/** A line or arrow joined to the closed shapes at its ends; a side is null when that end touches nothing. */
export interface OcrConnector {
  /** Index of the line or arrow in the shape list. */
  readonly lineShape: number;
  /** Index of the shape at the start of the line, or null. */
  readonly fromShape: number | null;
  /** Index of the shape at the end of the line (where an arrow points), or null. */
  readonly toShape: number | null;
  /** Where the line starts and ends; an end that touches a shape sits on that shape's edge. */
  readonly from: OcrPoint;
  readonly to: OcrPoint;
}
