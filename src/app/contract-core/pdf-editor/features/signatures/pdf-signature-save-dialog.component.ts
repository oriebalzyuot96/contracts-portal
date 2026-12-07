import { A11yModule } from '@angular/cdk/a11y';
import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { injectIsRtl } from '../safety-shared/feature-direction';
import { SaveDecision } from '../../enums/signatures-save-decision.enum';
import { PdfSignaturesService } from './pdf-signatures.service';

/**
 * Asked before a change that rewrites a signed PDF: rewriting invalidates the signatures, so the
 * person can keep them (the change is appended after the signed content), save anyway, or cancel.
 */
@Component({
  selector: 'dc-pdf-signature-save-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [A11yModule, TranslatePipe, MatIconModule],
  templateUrl: './pdf-signature-save-dialog.component.html',
  styleUrl: './pdf-signature-save-dialog.component.scss',
})
export class PdfSignatureSaveDialogComponent {
  private readonly service = inject(PdfSignaturesService);

  protected readonly rtl = injectIsRtl();
  protected readonly request = this.service.saveGuard;
  protected readonly Decision = SaveDecision;

  protected answer(decision: SaveDecision): void {
    this.service.answerSave(decision);
  }
}
