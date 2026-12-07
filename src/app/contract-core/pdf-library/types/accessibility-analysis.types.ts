import type { Rect } from '../page';
import type { TextBlock, TextWord } from './content-text.types';

/** A word of a page line with its box on the displayed page. */
export interface PlacedWord {
  readonly line: number;
  readonly index: number;
  readonly word: TextWord;
  readonly box: Rect;
}

/** Words of one line that sit together (a line cut where the gap is as wide as a column gutter). */
export interface LineSegment {
  readonly x0: number;
  readonly x1: number;
  readonly words: PlacedWord[];
}

export interface TableCell {
  /** Glyph indices in reading order. */
  readonly glyphs: number[];
  readonly text: string;
}

export interface FoundTable {
  readonly rows: TableCell[][];
  readonly columns: number;
  readonly ruled: boolean;
  readonly boldHeader: boolean;
  /** The table on the displayed page. */
  readonly box: Rect;
  /** Page lines (by index) the table takes. */
  readonly lines: Set<number>;
}

/** A text block with what it is taken to be. */
export interface ClassifiedBlock {
  readonly block: TextBlock;
  /** Heading style key (size and weight) when the block may be a heading. */
  readonly headingStyle: string | null;
  readonly box: Rect;
}

export interface HeadingStyle {
  readonly size: number;
  readonly bold: boolean;
}
