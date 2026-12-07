import type { RuledTable } from '../pdf-docx-ruled';
import type { DocxSourceLine } from './docx-source-line.model';

/** A stretch of lines to be written as paragraphs one after the other. */
export interface FlowBlock {
  readonly kind: 'flow';
  readonly lines: DocxSourceLine[];
}

/** Lines that sit in a grid: the columns of a page, or the cells of a table. */
export interface GridBlock {
  readonly kind: 'grid';
  /** `columns`: running text set in side-by-side columns (one row); `table`: rows of short cells. */
  readonly layout: 'columns' | 'table';
  readonly rtl: boolean;
  /** Column bounds from left to right, in points from the page's left edge. */
  readonly columns: readonly { left: number; right: number }[];
  /** Row by row, the lines of every column (left to right). */
  readonly rows: DocxSourceLine[][][];
  /** Per row and column, how many columns the cell there spans; 0 for a column a cell to its left covers. */
  readonly spans?: number[][];
  readonly lines: DocxSourceLine[];
}

/** A grid drawn with rules (borders, fills): its cells come from the rules. */
export interface RuledBlock {
  readonly kind: 'ruled';
  readonly table: RuledTable;
  readonly lines: DocxSourceLine[];
}

export type LayoutBlock = FlowBlock | GridBlock | RuledBlock;
