import { InjectionToken } from '@angular/core';
import type { PdfEditorBranding } from '../../types/pdf-editor-branding.types';

/** The brand colours and contract rules the editor uses in approval mode; the approval module provides them. */
export const PDF_EDITOR_BRANDING = new InjectionToken<PdfEditorBranding>('PDF_EDITOR_BRANDING', {
  providedIn: 'root',
  factory: () => ({
    brandColor: () => null,
    appliedBrandColor: () => null,
    approvalContract: () => null,
    approvalStepId: () => null,
    approvalAttachmentCount: () => 0,
    approvalFieldEdit: () => true,
  }),
});
