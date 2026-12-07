import type { DocxRun } from './docx-run.model';
import type { DocxRunLook } from './docx-run-look.model';

/** A line of text on a PDF page, in points from the page's top-left corner. */
export interface DocxSourceLine extends DocxRunLook {
  readonly text: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Font size in points. */
  readonly size: number;
  readonly dir: 'ltr' | 'rtl';
  /** The line's pieces in reading order, when their looks differ; they spell the line's text. */
  readonly runs?: readonly DocxRun[];
  /** Where text starts again after a gap. Left-to-right lines list these from the left; right-to-left lines list the right-hand cell first. */
  readonly stops?: readonly DocxLineStop[];
}

export interface DocxLineStop {
  /** Where the text before the gap ends and where the text after it starts, in points from the page's left edge. */
  readonly from: number;
  readonly x: number;
  /** How many characters of the line's text, white space left out, come before the gap. */
  readonly at: number;
}
