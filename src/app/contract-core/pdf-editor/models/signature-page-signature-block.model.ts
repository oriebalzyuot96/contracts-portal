import type { PdfRect } from './geometry-pdf-rect.model';

/** One party's place on a signatures page, in PDF points from the top left. */
export interface SignatureBlock {
  readonly box: PdfRect;
  /** Where the party's name is written. */
  readonly name: PdfRect;
  /** Where the signature field goes. */
  readonly signature: PdfRect;
  /** Where the sign date field goes. */
  readonly date: PdfRect;
}
