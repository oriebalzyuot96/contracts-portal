import type { PdfRect } from './geometry-pdf-rect.model';

/** A piece of text drawn on the page, so it can be offered for editing like the PDF's own lines. */
export interface DrawnText {
  readonly text: string;
  readonly rect: PdfRect;
  readonly size: number;
  readonly serif: boolean;
}
