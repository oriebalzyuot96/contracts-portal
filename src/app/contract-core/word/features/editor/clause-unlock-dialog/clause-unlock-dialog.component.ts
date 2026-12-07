import { ChangeDetectionStrategy, Component, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ClauseLockService } from '../../../core/services/clause-lock/clause-lock.service';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';

/** Asks before a locked clause's wording becomes editable again. */
@Component({
  selector: 'dc-wce-clause-unlock-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, TranslatePipe],
  templateUrl: './clause-unlock-dialog.component.html',
  styleUrl: './clause-unlock-dialog.component.scss',
})
export class ClauseUnlockDialog {
  protected readonly locks = inject(ClauseLockService);
}
