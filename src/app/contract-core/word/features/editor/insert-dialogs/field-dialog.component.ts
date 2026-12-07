import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { docCounts } from '../../../engine/doc-counts';
import { DocField, docFieldCode, documentFieldText } from '../../../engine/doc-fields';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { FieldChoice } from './models/field-dialog.model';

/**
 * Insert Field: page, page count and section pages, the document title, author, subject,
 * keywords, comments and file name, and any custom property from Document properties. The field
 * keeps itself up to date; the text shown is the value now.
 */
@Component({
  selector: 'dc-wce-field-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, TranslatePipe],
  templateUrl: './field-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class FieldDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  private readonly doc = this.session.editor!.doc;
  protected readonly Property = DocField.Property;
  protected readonly kind = signal(DocField.Page);
  protected readonly propertyName = signal(this.doc.props.custom[0]?.name ?? '');
  protected readonly choices: FieldChoice[] = [
    { kind: DocField.Page, label: this.t('WORD_EDITOR_FIELD_PAGE') },
    { kind: DocField.PageCount, label: this.t('WORD_EDITOR_FIELD_PAGE_COUNT') },
    { kind: DocField.SectionPages, label: this.t('WORD_EDITOR_FIELD_SECTION_PAGES') },
    { kind: DocField.Title, label: this.t('WORD_EDITOR_PROPS_TITLE') },
    { kind: DocField.Author, label: this.t('WORD_EDITOR_PROPS_AUTHOR') },
    { kind: DocField.Subject, label: this.t('WORD_EDITOR_PROPS_SUBJECT') },
    { kind: DocField.Keywords, label: this.t('WORD_EDITOR_PROPS_KEYWORDS') },
    { kind: DocField.Comments, label: this.t('WORD_EDITOR_PROPS_COMMENTS') },
    { kind: DocField.FileName, label: this.t('WORD_EDITOR_FIELD_FILE_NAME') },
    { kind: DocField.NumWords, label: this.t('WORD_EDITOR_FIELD_NUM_WORDS') },
    { kind: DocField.NumChars, label: this.t('WORD_EDITOR_FIELD_NUM_CHARS') },
    { kind: DocField.Property, label: this.t('WORD_EDITOR_FIELD_PROPERTY') },
  ];
  protected readonly propertyOptions: DropdownOption<string>[] = this.doc.props.custom.map(c => ({
    value: c.name,
    label: c.name,
  }));

  protected readonly code = computed(() => docFieldCode(this.kind(), this.propertyName()));
  protected readonly blocked = computed(
    () => this.kind() === DocField.Property && !this.propertyName()
  );
  protected readonly preview = computed(() => {
    const pages = String(Math.max(1, this.session.pageCount()));
    switch (this.kind()) {
      case DocField.Page:
        return '1';
      case DocField.PageCount:
      case DocField.SectionPages:
        return pages;
      default:
        return (
          documentFieldText(this.code(), this.doc.title, this.doc.props, this.doc.fileName, () =>
            docCounts(this.doc.body)
          ) ?? ''
        );
    }
  });

  protected move(event: KeyboardEvent): void {
    const step = event.key === 'ArrowDown' ? 1 : event.key === 'ArrowUp' ? -1 : 0;
    if (!step) return;
    event.preventDefault();
    const i = this.choices.findIndex(c => c.kind === this.kind());
    const next = this.choices[Math.min(this.choices.length - 1, Math.max(0, i + step))];
    this.kind.set(next.kind);
  }

  protected apply(): void {
    if (this.blocked()) return;
    this.commands.insertDocumentField(this.code(), this.preview());
    this.closed.emit();
  }
}
