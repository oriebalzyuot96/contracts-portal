import type { PdfRect } from './geometry-pdf-rect.model';
import type { SignatureBlock } from './signature-page-signature-block.model';

/** A party's place on the page: its box and where each of its parts goes. */
export interface TemplateBlock extends SignatureBlock {
  readonly role: PdfRect;
  readonly extra: PdfRect;
  readonly seal: PdfRect | null;
}
