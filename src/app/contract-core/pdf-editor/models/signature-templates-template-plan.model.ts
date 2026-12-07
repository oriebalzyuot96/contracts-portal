import type { PdfRect } from './geometry-pdf-rect.model';
import type { SignaturePagePlan } from './signature-page-plan.model';
import type { TemplateBlock } from './signature-templates-template-block.model';

export interface TemplatePlan extends SignaturePagePlan {
  readonly blocks: readonly TemplateBlock[];
  readonly header: PdfRect;
  readonly subtitle: PdfRect;
  readonly note: PdfRect;
  /** Witness lines, for the styles that have them. */
  readonly witnesses: readonly PdfRect[];
}
