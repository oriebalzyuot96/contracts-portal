import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { synonymsOf } from '../../../engine/thesaurus';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';

/**
 * Thesaurus: synonyms of the word at the caret from the list bundled with the editor, in Arabic
 * and English, no service involved. A search box looks up any other word; Replace puts the chosen
 * synonym in the text in the capitalisation of the word it replaces.
 */
@Component({
  selector: 'dc-wce-thesaurus-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, TextField, TranslatePipe],
  templateUrl: './thesaurus-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class ThesaurusDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);

  private readonly target = this.session.editor!.thesaurusTarget();
  protected readonly word = signal(this.target?.text.trim() ?? '');
  protected readonly chosen = signal<string | null>(null);
  protected readonly synonyms = computed(() => synonymsOf(this.word()));
  protected readonly rtl = this.session.fmt().rtl;

  protected lookUp(text: string): void {
    this.word.set(text.trim());
    this.chosen.set(null);
  }

  protected replace(synonym: string | null = this.chosen()): void {
    if (!synonym || !this.target) return;
    this.commands.replaceWithSynonym(this.target, synonym);
    this.closed.emit();
  }
}
