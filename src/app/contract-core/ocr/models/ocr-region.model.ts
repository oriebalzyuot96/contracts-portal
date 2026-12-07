import type { OcrRegionKind } from '../enums/ocr-region-kind.enum';
import type { OcrBox } from './ocr-box.model';
import type { OcrChart } from './ocr-chart.model';
import type { OcrLine } from './ocr-line.model';
import type { OcrShape } from './ocr-shape.model';
import type { OcrTable } from './ocr-table.model';

/** One part of a page with its kind; only the field that belongs to the kind is filled. */
export interface OcrRegion {
  readonly kind: OcrRegionKind;
  readonly box: OcrBox;
  /** The recognised lines of a text region, or the text found inside a shape or beside a chart. */
  readonly lines: readonly OcrLine[];
  readonly table?: OcrTable;
  /** Text of each table cell, keyed "row:col". */
  readonly cellText?: ReadonlyMap<string, string>;
  readonly chart?: OcrChart;
  readonly shape?: OcrShape;
  /** A picture region that looks like a round or oval stamp. */
  readonly stamp?: boolean;
}
