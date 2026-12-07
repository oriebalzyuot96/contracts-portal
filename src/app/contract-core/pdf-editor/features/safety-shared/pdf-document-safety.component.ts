import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { PdfRedactionPanelComponent } from '../redaction/pdf-redaction-panel.component';
import { PDF_REDACTION_HOST } from '../../constants/redaction.constants';
import { PdfRepairNoticeComponent } from '../repair/pdf-repair-notice.component';
import { PdfSignatureSaveDialogComponent } from '../signatures/pdf-signature-save-dialog.component';

/**
 * Everything the document-safety features show over the pages, as one element for the editor to
 * place: the repair notice, the signatures save question,
 * and (where the editor offers redaction) the redaction flow.
 */
@Component({
  selector: 'dc-pdf-document-safety',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    PdfRepairNoticeComponent,
    PdfSignatureSaveDialogComponent,
    PdfRedactionPanelComponent,
  ],
  templateUrl: './pdf-document-safety.component.html',
  styleUrl: './pdf-document-safety.component.scss',
})
export class PdfDocumentSafetyComponent {
  protected readonly redactionOffered = inject(PDF_REDACTION_HOST, { optional: true }) !== null;
}
