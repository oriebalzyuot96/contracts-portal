import type { GridBlock, RuledBlock } from './layout-block.model';
import type { DocxSourceLine } from './docx-source-line.model';

/** A paragraph being gathered from the page's lines, before it is written. */
export interface Working {
  lines: DocxSourceLine[];
  center: boolean;
  marker: string;
  /** Tab stops, in points from the left edge of the text area, for pieces set on one row. */
  tabs: number[];
  grid?: GridBlock;
  ruled?: RuledBlock;
}
