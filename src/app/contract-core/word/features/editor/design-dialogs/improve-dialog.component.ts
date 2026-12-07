import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ImproveService } from '../../../core/services/improve/improve.service';
import { IMPROVE_DEFAULT_ON, TABLE_DESIGNS } from '../../../engine/improve/improve.constants';
import { ImproveKind } from '../../../engine/improve/improve.enum';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { IMPROVE_ROWS } from './constants/improve.constants';
import { ImproveTableDesigns } from './improve-table-designs.component';

/**
 * Design > Improve document: what the scan found, one row per fix with its count, and the fixes to
 * apply ticked. A fix that found nothing is off and cannot be ticked. Redesign tables also asks for
 * a design. Apply runs the ticked fixes as one undo step.
 */
@Component({
  selector: 'dc-wce-improve-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, Dialog, ImproveTableDesigns, TranslatePipe],
  templateUrl: './improve-dialog.component.html',
  styleUrl: './improve-dialog.component.scss',
})
export class ImproveDialog {
  readonly closed = output<void>();
  private readonly improve = inject(ImproveService);
  private readonly counts = this.improve.counts();

  protected readonly Kind = ImproveKind;
  protected readonly rows = IMPROVE_ROWS.map(row => ({ ...row, count: this.counts?.[row.kind] ?? 0 }));
  protected readonly nothing = this.rows.every(row => !row.count);
  protected readonly ticked = signal<ReadonlySet<ImproveKind>>(new Set(IMPROVE_DEFAULT_ON.filter(kind => this.counts?.[kind])));
  protected readonly tableStyle = signal(TABLE_DESIGNS[0]);
  protected readonly canApply = computed(() => this.ticked().size > 0);

  protected toggle(kind: ImproveKind, on: boolean): void {
    this.ticked.update(now => {
      const next = new Set(now);
      if (on) next.add(kind);
      else next.delete(kind);
      return next;
    });
  }

  protected apply(): void {
    this.improve.apply([...this.ticked()], { tableStyle: this.tableStyle() });
    this.closed.emit();
  }
}
