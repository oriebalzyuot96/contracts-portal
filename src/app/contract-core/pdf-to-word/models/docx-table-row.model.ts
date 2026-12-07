import type { DocxTableCell } from './docx-table-cell.model';

/** A row of a table the converter writes in place of paragraphs. */
export interface DocxTableRow {
  /** The row's exact height, in points. */
  readonly height: number;
  /** The cells in the order they are written. */
  readonly cells: readonly DocxTableCell[];
  /** The row repeats at the top of each page. */
  readonly header?: boolean;
}
