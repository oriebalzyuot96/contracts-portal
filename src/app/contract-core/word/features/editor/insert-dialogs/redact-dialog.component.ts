import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { PdfPages } from '../../../core/enums/pdf-export.enum';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { FileActionsService } from '../../../core/services/file-actions/file-actions.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { RedactPattern, RedactSpec } from '../../../engine/redact';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Textarea } from '../../../shared/ui/textarea/textarea.component';
import { RedactChoice } from './models/redact-dialog.model';

/**
 * Redact: black out the selected text, or everything that looks like an e-mail address, IBAN,
 * national ID, phone or card number, or matches words typed here. The text is replaced by block
 * characters for good (undo only until the file is saved); a picture-only PDF can follow so the
 * copy sent out holds no text to extract.
 */
@Component({
  selector: 'dc-wce-redact-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, Dialog, Textarea, TranslatePipe],
  templateUrl: './redact-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class RedactDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly files = inject(FileActionsService);
  private readonly t = inject(I18nService).t.bind(inject(I18nService));

  protected readonly choices: RedactChoice[] = [
    { pattern: RedactPattern.Email, label: this.t('WORD_EDITOR_REDACT_EMAIL') },
    { pattern: RedactPattern.Iban, label: this.t('WORD_EDITOR_REDACT_IBAN') },
    { pattern: RedactPattern.NationalId, label: this.t('WORD_EDITOR_REDACT_NATIONAL_ID') },
    { pattern: RedactPattern.Phone, label: this.t('WORD_EDITOR_REDACT_PHONE') },
    { pattern: RedactPattern.Card, label: this.t('WORD_EDITOR_REDACT_CARD') },
  ];
  protected readonly picked = signal<RedactPattern[]>([]);
  protected readonly custom = signal('');
  protected readonly pictures = signal(false);
  protected readonly hasSelection = !this.session.editor!.collapsed;

  protected readonly spec = computed<RedactSpec>(() => ({
    patterns: this.picked(),
    custom: this.custom().split('\n'),
  }));
  protected readonly count = computed(() =>
    this.session.editor!.redactionMatches(this.spec()).reduce((n, h) => n + h.ranges.length, 0)
  );

  protected toggle(pattern: RedactPattern, on: boolean): void {
    this.picked.update(list => (on ? [...list, pattern] : list.filter(p => p !== pattern)));
  }

  protected redactSelection(): void {
    this.finish(this.commands.redact(this.spec(), true));
  }

  protected redactMatches(): void {
    this.finish(this.commands.redact(this.spec(), false));
  }

  private finish(done: number): void {
    if (done && this.pictures()) {
      this.files.setPdfPages(PdfPages.Pictures);
      void this.files.exportPdf();
    }
    this.closed.emit();
  }
}
