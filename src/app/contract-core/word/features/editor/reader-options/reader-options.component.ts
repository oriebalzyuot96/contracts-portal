import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { ReadColor, ReadColumn, ReadFocus } from '../../../core/enums/reader-options.enum';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';

/**
 * Read mode's Immersive Reader choices, in the read bar: column width, page colour, line focus,
 * text spacing and syllable marks. They change how the text shows and never the document, and are
 * kept for the person between visits.
 */
@Component({
  selector: 'dc-wce-reader-options',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Dropdown, IconButton, TranslatePipe],
  templateUrl: './reader-options.component.html',
  styleUrl: './reader-options.component.scss',
})
export class ReaderOptions {
  protected readonly session = inject(EditorSessionService);
  private readonly i18n = inject(I18nService);
  protected readonly reader = computed(() => this.session.viewPrefs().reader);

  protected readonly columnOptions: DropdownOption<ReadColumn>[] = [
    { value: ReadColumn.Narrow, label: this.i18n.t('WORD_EDITOR_READER_COLUMN_NARROW'), testId: 'reader-column-narrow' },
    { value: ReadColumn.Moderate, label: this.i18n.t('WORD_EDITOR_READER_COLUMN_MODERATE'), testId: 'reader-column-moderate' },
    { value: ReadColumn.Wide, label: this.i18n.t('WORD_EDITOR_READER_COLUMN_WIDE'), testId: 'reader-column-wide' },
  ];
  protected readonly colorOptions: DropdownOption<ReadColor>[] = [
    { value: ReadColor.None, label: this.i18n.t('WORD_EDITOR_READER_COLOR_NONE'), testId: 'reader-color-none' },
    { value: ReadColor.Sepia, label: this.i18n.t('WORD_EDITOR_READER_COLOR_SEPIA'), testId: 'reader-color-sepia' },
    { value: ReadColor.Inverse, label: this.i18n.t('WORD_EDITOR_READER_COLOR_INVERSE'), testId: 'reader-color-inverse' },
  ];
  protected readonly focusOptions: DropdownOption<ReadFocus>[] = [
    { value: 0, label: this.i18n.t('WORD_EDITOR_READER_FOCUS_OFF'), testId: 'reader-focus-0' },
    { value: 1, label: this.i18n.t('WORD_EDITOR_READER_FOCUS_ONE'), testId: 'reader-focus-1' },
    { value: 3, label: this.i18n.t('WORD_EDITOR_READER_FOCUS_THREE'), testId: 'reader-focus-3' },
    { value: 5, label: this.i18n.t('WORD_EDITOR_READER_FOCUS_FIVE'), testId: 'reader-focus-5' },
  ];

  protected set(change: Parameters<EditorSessionService['viewing']['setReader']>[0]): void {
    this.session.viewing.setReader(change);
    this.session.view?.focus();
  }
}
