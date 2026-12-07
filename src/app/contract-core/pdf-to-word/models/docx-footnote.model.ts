import type { DocxParagraph } from './docx-paragraph.model';

/** A footnote of the document: its number in the body is a reference to it. */
export interface DocxFootnote {
  readonly id: number;
  readonly paragraphs: readonly DocxParagraph[];
}
