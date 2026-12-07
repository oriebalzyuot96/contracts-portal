import type { DocxAlign } from '../types/docx-align.types';
import type { DocxParagraphRun } from './docx-paragraph-run.model';

export interface DocxHeaderLine {
  /** The look of the line's text. */
  readonly look: DocxParagraphRun;
  /** The line's text; a field part stands for the page number or the page count. */
  readonly parts: readonly { readonly text?: string; readonly field?: 'PAGE' | 'NUMPAGES' }[];
  /** Where the line sat on the page: centred, or nearer its left or right side. */
  readonly align: DocxAlign;
  readonly dir: 'ltr' | 'rtl';
  /** The line's left edge and width, and the page's width, in points. */
  readonly x: number;
  readonly width: number;
  readonly pageWidth: number;
  /** The line's distance from the page's top (header) or bottom (footer) edge, in points. */
  readonly edge: number;
  /** The height of the line's glyphs, in points. */
  readonly height: number;
}
