import type { DocxAlign } from '../types/docx-align.types';
import type { DocxListItem } from './docx-list-item.model';
import type { DocxParagraphRun } from './docx-paragraph-run.model';
import type { DocxTable } from './docx-table.model';
import type { DocxTextBox } from './docx-text-box.model';

/** A paragraph of the Word document, joined from lines that read as one block. */
export interface DocxParagraph {
  readonly text: string;
  readonly size: number;
  readonly dir: 'ltr' | 'rtl';
  readonly bold: boolean;
  readonly center: boolean;
  /** Space above the paragraph, in points. */
  readonly spaceBefore: number;
  /** First paragraph of a page after the first: starts a new page in Word. */
  readonly pageBreakBefore: boolean;
  readonly runs?: readonly DocxParagraphRun[];
  readonly align?: DocxAlign;
  /** Indent from the leading edge, in points. */
  readonly indent?: number;
  /** Indent from the trailing edge, in points. */
  readonly rightIndent?: number;
  /** Tab stops in points from the left edge of the text area. */
  readonly tabs?: readonly number[];
  /** Extra indent of the first line (negative: hanging), in points. */
  readonly firstLine?: number;
  /** Exact line height in points. */
  readonly lineHeight?: number;
  /** Where the text starts after a list marker, in points from the leading edge. */
  readonly markerTab?: number;
  /** Where the paragraph's first line box starts on the page, in points from the top. */
  readonly top?: number;
  /** How many lines of the PDF the paragraph was joined from. */
  readonly lineCount?: number;
  /** Set when the block is a table: the paragraph then only carries its place on the page. */
  readonly table?: DocxTable;
  /** Boxes anchored to this paragraph. */
  readonly boxes?: readonly DocxTextBox[];
  /** Set when the paragraph is an item of a Word list. */
  readonly list?: DocxListItem;
}
