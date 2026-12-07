import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { LANGUAGES, LanguageScope } from '../../../engine/language';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';

/** Set language: the language of the selected text, its paragraph or the whole document. */
@Component({
  selector: 'dc-wce-language-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, Segmented, TranslatePipe],
  templateUrl: './language-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class LanguageDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly t = inject(I18nService).t.bind(inject(I18nService));

  private readonly editor = this.session.editor!;
  protected readonly tag = signal(this.editor.languageAtCaret() ?? LANGUAGES[0].tag);
  protected readonly scope = signal(
    this.editor.collapsed ? LanguageScope.Paragraph : LanguageScope.Selection
  );

  protected readonly options: DropdownOption<string>[] = LANGUAGES.map(l => ({
    value: l.tag,
    label: this.t(l.key),
    testId: 'language-' + l.tag,
  }));
  protected readonly scopeOptions: SegmentOption<LanguageScope>[] = [
    {
      value: LanguageScope.Selection,
      label: this.t('WORD_EDITOR_LANGUAGE_SELECTION'),
      testId: 'language-scope-selection',
    },
    {
      value: LanguageScope.Paragraph,
      label: this.t('WORD_EDITOR_LANGUAGE_PARAGRAPH'),
      testId: 'language-scope-paragraph',
    },
    {
      value: LanguageScope.Document,
      label: this.t('WORD_EDITOR_LANGUAGE_DOCUMENT'),
      testId: 'language-scope-document',
    },
  ];
  protected readonly selectionOnly = this.editor.collapsed;

  protected apply(): void {
    this.commands.setLanguage(this.tag(), this.scope());
    this.closed.emit();
  }
}
