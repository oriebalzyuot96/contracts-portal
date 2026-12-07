import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { AutoCorrectOptions, DEFAULT_AUTOCORRECT } from '../../../engine/autocorrect';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { AutoCorrectRow } from './models/autocorrect-dialog.model';

const ROWS: AutoCorrectRow[] = [
  { key: 'replace', label: 'WORD_EDITOR_AUTOCORRECT_REPLACE', hint: 'WORD_EDITOR_AUTOCORRECT_REPLACE_HINT' },
  { key: 'smartQuotes', label: 'WORD_EDITOR_AUTOCORRECT_QUOTES', hint: 'WORD_EDITOR_AUTOCORRECT_QUOTES_HINT' },
  { key: 'capitalise', label: 'WORD_EDITOR_AUTOCORRECT_CAPITALISE', hint: 'WORD_EDITOR_AUTOCORRECT_CAPITALISE_HINT' },
  { key: 'lists', label: 'WORD_EDITOR_AUTOCORRECT_LISTS', hint: 'WORD_EDITOR_AUTOCORRECT_LISTS_HINT' },
  { key: 'links', label: 'WORD_EDITOR_AUTOCORRECT_LINKS', hint: 'WORD_EDITOR_AUTOCORRECT_LINKS_HINT' },
];

/** AutoCorrect options: which tidying happens while typing; Backspace right after undoes a correction. */
@Component({
  selector: 'dc-wce-autocorrect-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, Dialog, TranslatePipe],
  templateUrl: './autocorrect-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class AutoCorrectDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);

  protected readonly rows = ROWS;
  protected readonly options = signal<AutoCorrectOptions>({ ...this.session.autoCorrect() });
  protected readonly changed = computed(
    () => JSON.stringify(this.options()) !== JSON.stringify(this.session.autoCorrect())
  );

  protected set(key: keyof AutoCorrectOptions, value: boolean): void {
    this.options.update(o => ({ ...o, [key]: value }));
  }

  protected restore(): void {
    this.options.set({ ...DEFAULT_AUTOCORRECT });
  }

  protected apply(): void {
    this.commands.setAutoCorrect(this.options());
    this.closed.emit();
  }
}
