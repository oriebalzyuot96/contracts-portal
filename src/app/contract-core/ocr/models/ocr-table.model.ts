import type { OcrBox } from './ocr-box.model';
import type { OcrRuleStyle } from './ocr-rule-style.model';
import type { OcrTableCell } from './ocr-table-cell.model';

export interface OcrTable {
  readonly box: OcrBox;
  /** Positions of the horizontal rules (top to bottom) and vertical rules (left to right). */
  readonly rowEdges: readonly number[];
  readonly colEdges: readonly number[];
  /** Cells in row-major order; a merged cell appears once, with its spans. */
  readonly cells: readonly OcrTableCell[];
  /** True when the grid came from drawn rules, false when it was inferred from aligned words. */
  readonly ruled: boolean;
  /** Number of leading rows that are a header, when one was recognised. */
  readonly headerRows?: number;
  /** The measured look of the drawn rules, when the table is ruled. */
  readonly rule?: OcrRuleStyle;
}
