import type { DocxRunLook } from './docx-run-look.model';

/** A piece of a line set in one look, in points from the page's top-left corner. */
export interface DocxRun extends DocxRunLook {
  /** Set when the piece is the mark of a footnote: it is written as a reference to footnote `footnoteId`. */
  readonly footnoteId?: number;
  readonly text: string;
  readonly x: number;
  readonly width: number;
  readonly size: number;
  /** The piece's own left and right edges on the page, when its glyphs were read: `x` and `width` follow its first glyph. */
  readonly left?: number;
  readonly right?: number;
}
