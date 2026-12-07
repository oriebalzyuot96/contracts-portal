import type { Provider } from '@angular/core';
import { PdfRedactionService } from '../features/redaction/pdf-redaction.service';
import { PdfRepairService } from '../features/repair/pdf-repair.service';
import { PdfSignaturesService } from '../features/signatures/pdf-signatures.service';
import { PdfDocumentIntakeService } from '../features/safety-shared/pdf-document-intake.service';

/**
 * The services behind `dc-pdf-document-safety`, for the editor component's `providers`. The
 * redaction flow also needs `PDF_REDACTION_HOST`, which the editor provides from its own tools.
 */
export const DOCUMENT_SAFETY_PROVIDERS: readonly Provider[] = [
  PdfRepairService,
  PdfSignaturesService,
  PdfDocumentIntakeService,
  PdfRedactionService,
];
