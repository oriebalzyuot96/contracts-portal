import type { DesignPart } from '../../../../engine/designed-blocks';
import type { PagePart } from '../../../../engine/building-blocks';

/** One line of a page's thumbnail. */
export type ThumbLine = { kind: PagePart['kind']; text: string };

/** One line of a designed page's thumbnail; a frame holds its own lines, a table its column and row counts. */
export type DesignThumb = {
  kind: DesignPart['kind'];
  text: string;
  cols?: number;
  rows?: number;
  inner?: DesignThumb[];
};

/** A catalogue table's preview: its column and row counts and how many last rows are totals. */
export type TableThumb = { cols: number; rows: number; totals: number };
