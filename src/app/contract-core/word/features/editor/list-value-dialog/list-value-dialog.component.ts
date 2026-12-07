import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { ListsService } from '../../../core/services/lists/lists.service';
import { TranslatePipe } from '@ngx-translate/core';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';

/** Word's Set Numbering Value: the list restarts at the caret's item with the value typed. */
@Component({
  selector: 'dc-wce-list-value-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, TextField, TranslatePipe],
  templateUrl: './list-value-dialog.component.html',
  styleUrl: './list-value-dialog.component.scss',
})
export class ListValueDialog {
  readonly closed = output<void>();
  private readonly lists = inject(ListsService);
  protected readonly value = signal(1);

  protected read(text: string): void {
    const n = parseInt(text, 10);
    this.value.set(Number.isFinite(n) && n >= 0 ? n : 1);
  }

  protected apply(): void {
    void this.lists.setValue(this.value());
  }
}
