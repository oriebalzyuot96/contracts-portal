import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { injectIsRtl } from '../safety-shared/feature-direction';
import { RepairOutcome } from '../../enums/repair-outcome.enum';
import { PdfRepairService } from './pdf-repair.service';
import { REPAIR_FAILURE_KEYS } from '../../constants/repair.constants';

/**
 * The notice shown when the open PDF was damaged: what was repaired, in plain words, without
 * getting in the way of the pages; or why the file could not be opened.
 */
@Component({
  selector: 'dc-pdf-repair-notice',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './pdf-repair-notice.component.html',
  styleUrl: './pdf-repair-notice.component.scss',
})
export class PdfRepairNoticeComponent {
  private readonly repair = inject(PdfRepairService);

  protected readonly rtl = injectIsRtl();
  protected readonly notice = this.repair.notice;
  protected readonly failed = computed(() => this.notice()?.outcome === RepairOutcome.Unrepairable);
  protected readonly failureKey = computed(() => {
    const failure = this.notice()?.failure;
    return failure ? REPAIR_FAILURE_KEYS[failure] : null;
  });

  protected dismiss(): void {
    this.repair.dismiss();
  }
}
