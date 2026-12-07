import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { ReferencesService } from '../../../core/services/references/references.service';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { MAX_ENTRY } from './constants/references-dialogs.constants';

/** Word's Mark Index Entry: main entry (the selection to start with), subentry, Mark or Mark All. */
@Component({
  selector: 'dc-wce-mark-entry-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, TextField, TranslatePipe],
  styleUrl: '../insert-dialogs/insert-dialogs.scss',
  templateUrl: './mark-entry-dialog.component.html',
})
export class MarkEntryDialog {
  readonly closed = output<void>();
  private readonly references = inject(ReferencesService);
  private readonly selected = (() => {
    const ed = inject(EditorSessionService).editor;
    return ed && !ed.collapsed ? ed.selectedText().split('\n')[0].trim().slice(0, MAX_ENTRY) : '';
  })();
  protected readonly canMarkAll = !!this.selected;
  protected readonly main = signal(this.selected);
  protected readonly sub = signal('');
  protected readonly see = signal('');
  protected readonly max = MAX_ENTRY;

  protected mark(all: boolean) {
    if (!this.main().trim()) return;
    const mark = { main: this.main(), sub: this.sub() || null, see: this.see().trim() || null };
    if (this.references.markEntry(mark, all))
      this.closed.emit();
  }
}
