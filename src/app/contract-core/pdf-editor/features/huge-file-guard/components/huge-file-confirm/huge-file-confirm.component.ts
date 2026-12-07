import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { FeatureDialog } from '../../../editor-port/feature-dialog';
import { HugeFileGuardService } from '../../services/huge-file-guard.service';

/** The question before a page-wide operation on a huge document: its size, an estimate, go on or not. */
@Component({
  selector: 'dc-pdf-huge-file-confirm',
  imports: [TranslatePipe],
  templateUrl: './huge-file-confirm.component.html',
  styleUrl: './huge-file-confirm.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class HugeFileConfirmComponent extends FeatureDialog {
  protected readonly guard = inject(HugeFileGuardService);
}
