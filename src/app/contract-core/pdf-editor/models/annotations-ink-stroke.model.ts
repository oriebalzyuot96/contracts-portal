/**
 * Marks made on a page while editing its text: freehand pen strokes, a highlighter, sticky notes and
 * ready-made approval stamps, plus the Word-style character transforms (superscript, subscript,
 * small capitals). Everything is drawn to a PNG and written onto the page like other edits, so it
 * looks the same in every PDF reader.
 */

/** One stroke of the pen, in points from the box's top-left corner. */
export interface InkStroke {
  readonly points: readonly { readonly x: number; readonly y: number }[];
  readonly color: string;
  readonly width: number;
  /** The highlighter: wide, see-through and flat-ended. */
  readonly highlighter?: boolean;
}
