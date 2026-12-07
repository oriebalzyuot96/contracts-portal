import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { Textarea } from '../../../shared/ui/textarea/textarea.component';
import { TableLang } from '../../../engine/insert-blocks.enum';

const MAX_TEXT = 120;

/**
 * Word's Signature Line setup: the suggested signer, title, e-mail and instructions, and whether
 * to show a date. The line itself is drawn; signing happens in a signature field, which the
 * dialog can add over the line where signature fields are on.
 */
@Component({
  selector: 'dc-wce-signature-line-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, Dialog, TextField, Textarea, TranslatePipe],
  templateUrl: './signature-line-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class SignatureLineDialog {
  readonly closed = output<void>();
  protected readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);

  protected readonly name = signal('');
  protected readonly title = signal('');
  protected readonly email = signal('');
  protected readonly instructions = signal('');
  protected readonly showDate = signal(true);
  protected readonly withField = signal(false);
  protected readonly maxText = MAX_TEXT;
  protected readonly rtl = this.session.fmt().rtl;

  protected apply(): void {
    this.commands.insertSignatureLine(
      {
        name: this.name(),
        title: this.title(),
        email: this.email(),
        instructions: this.instructions(),
        showDate: this.showDate(),
        lang: this.rtl ? TableLang.Ar : TableLang.En,
      },
      this.withField() && this.session.features.signatures()
    );
    this.closed.emit();
  }
}
