import type { PdfRect } from './geometry-pdf-rect.model';

/** A line of text on a page: items on one baseline, close enough to read as one phrase. */
export interface PageTextLine extends PdfRect {
  readonly text: string;
  readonly size: number;
  readonly family: string;
  readonly dir: 'ltr' | 'rtl';
  /** The text before runs of spaces were collapsed, so the document check can see them. */
  readonly spaced?: string;
  /** Set only when the page's fonts were read: the line is set mostly in a bold font. */
  readonly bold?: boolean;
}
