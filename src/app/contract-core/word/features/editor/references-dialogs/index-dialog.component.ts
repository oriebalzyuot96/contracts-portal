import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ReferencesService } from '../../../core/services/references/references.service';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';
import type { IndexColumns } from '../../../engine/references';

/** Word's Insert Index: one to four columns; Arabic entries sort first in a right-to-left document. */
@Component({
  selector: 'dc-wce-index-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Segmented, TranslatePipe],
  styleUrl: '../insert-dialogs/insert-dialogs.scss',
  templateUrl: './index-dialog.component.html',
})
export class IndexDialog {
  readonly closed = output<void>();
  private readonly references = inject(ReferencesService);
  protected readonly columns = signal<IndexColumns>(2);
  protected readonly columnOptions: SegmentOption<IndexColumns>[] = ([1, 2, 3, 4] as const).map(
    n => ({ value: n, label: String(n), testId: `index-columns-${n}` })
  );

  protected apply() {
    this.references.insertIndex({ columns: this.columns() });
    this.closed.emit();
  }
}
