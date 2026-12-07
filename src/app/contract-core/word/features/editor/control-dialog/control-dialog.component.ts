import {
  ChangeDetectionStrategy,
  Component,
  inject,
  input,
  linkedSignal,
  output,
  signal,
} from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ControlOption } from '../../../engine/content-controls';
import { FormControlsService } from '../../../core/services/form-controls/form-controls.service';
import type { ControlRequest } from '../../../core/services/form-controls/types/form-controls.types';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { Textarea } from '../../../shared/ui/textarea/textarea.component';

/** Adds a drop-down list (title and one item per line), or fills a list or date control. */
@Component({
  selector: 'dc-wce-control-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, TextField, Textarea, TranslatePipe],
  templateUrl: './control-dialog.component.html',
  styleUrl: './control-dialog.component.scss',
})
export class ControlDialog {
  readonly request = input.required<ControlRequest>();
  readonly closed = output<void>();
  private readonly controls = inject(FormControlsService);

  protected readonly title = signal('');
  protected readonly items = signal('');
  protected readonly date = linkedSignal(() => {
    const r = this.request();
    return r.mode === 'date' ? r.date : '';
  });

  protected hasItems(): boolean {
    return this.items()
      .split('\n')
      .some(l => l.trim());
  }

  protected insert(): void {
    this.controls.insertList(this.title(), this.items().split('\n'));
  }

  protected pick(option: ControlOption): void {
    const r = this.request();
    if (r.mode === 'pick') this.controls.pick(r.pos, option);
  }

  protected applyDate(): void {
    const r = this.request();
    if (r.mode === 'date') this.controls.setDate(r.pos, this.date());
  }
}
