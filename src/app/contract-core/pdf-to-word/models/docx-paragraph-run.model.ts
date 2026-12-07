import type { DocxRunLook } from './docx-run-look.model';

/** A stretch of a paragraph's text in one look. */
export interface DocxParagraphRun extends DocxRunLook {
  readonly text: string;
  readonly size: number;
  /** A reference to a footnote; the run holds no text. */
  readonly footnoteId?: number;
  /** The footnote's own number at the start of its text; the run holds no text. */
  readonly footnoteMark?: boolean;
  /** Word does not check the run's spelling: a watermark's name would get a wavy underline. */
  readonly noProof?: boolean;
}
