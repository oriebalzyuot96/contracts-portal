import type { PdfRect } from '../models/geometry-pdf-rect.model';

/** One place the phrase occurs: a page and the phrase's box in PDF points, top-left origin. */
export interface AnchorMatch {
  readonly page: number;
  readonly box: PdfRect;
  /** The text around the match, for the preview list. */
  readonly snippet: string;
  /** The phrase is written right to left. */
  readonly rtl: boolean;
}
