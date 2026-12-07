import type { PdfRect } from './geometry-pdf-rect.model';
import type { SignatureBlock } from './signature-page-signature-block.model';

export interface SignaturePagePlan {
  readonly title: PdfRect;
  readonly blocks: readonly SignatureBlock[];
}
