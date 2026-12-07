import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ReferencesService } from '../../../core/services/references/references.service';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { authorityCategoryOptions } from './authority-categories';

const ALL = 'all';

/** Word's Insert Table of Authorities: one category, or every category that has a marked citation. */
@Component({
  selector: 'dc-wce-authorities-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, TranslatePipe],
  styleUrl: '../insert-dialogs/insert-dialogs.scss',
  templateUrl: './authorities-dialog.component.html',
})
export class AuthoritiesDialog {
  readonly closed = output<void>();
  private readonly references = inject(ReferencesService);
  private readonly i18n = inject(I18nService);
  protected readonly marked =
    inject(EditorSessionService).editor?.authorityCategories().length ?? 0;
  protected readonly category = signal(ALL);
  protected readonly categories: DropdownOption[] = [
    {
      value: ALL,
      label: this.i18n.t('WORD_EDITOR_AUTHORITY_ALL'),
      testId: 'authorities-category-all',
    },
    ...authorityCategoryOptions(this.i18n.t.bind(this.i18n), 'authorities-category'),
  ];

  protected apply() {
    this.references.insertAuthorities(this.category() === ALL ? null : +this.category());
    this.closed.emit();
  }
}
