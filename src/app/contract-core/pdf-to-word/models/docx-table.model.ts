import type { DocxTableRow } from './docx-table-row.model';

/** A table: the cells of a PDF grid, or the columns of a page, set without borders. */
export interface DocxTable {
  readonly rtl: boolean;
  /** The grid columns' widths in the order the cells are written, in points. */
  readonly widths: readonly number[];
  /** Borders drawn around every cell, or none. */
  readonly bordered?: boolean;
  /** Distance of the table from the text area's leading edge, in points. */
  readonly indent: number;
  readonly rows: readonly DocxTableRow[];
  /**
   * Running text set in side-by-side columns: its one row's cells are written as the columns of a
   * Word section, so the text flows down each column instead of sitting in fixed-height cells.
   */
  readonly flow?: boolean;
}
