import { ChangeDetectionStrategy, Component, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { ReferencesService } from '../../../core/services/references/references.service';
import { AuthorityCategory } from '../../../engine/authorities';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { TextField } from '../../../shared/ui/text-field/text-field.component';
import { authorityCategoryOptions } from './authority-categories';
import { MAX_ENTRY } from './constants/references-dialogs.constants';

/**
 * Word's Mark Citation: the selected text is the long citation of an authority (a case, a law...),
 * with a short form and a category; Mark All also marks the later places that name it.
 */
@Component({
  selector: 'dc-wce-mark-citation-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, TextField, TranslatePipe],
  styleUrl: '../insert-dialogs/insert-dialogs.scss',
  templateUrl: './mark-citation-dialog.component.html',
})
export class MarkCitationDialog {
  readonly closed = output<void>();
  private readonly references = inject(ReferencesService);
  private readonly i18n = inject(I18nService);
  private readonly selected = (() => {
    const ed = inject(EditorSessionService).editor;
    return ed && !ed.collapsed ? ed.selectedText().split('\n')[0].trim().slice(0, MAX_ENTRY) : '';
  })();
  protected readonly long = signal(this.selected);
  protected readonly short = signal(this.selected);
  protected readonly category = signal(String(AuthorityCategory.Cases));
  protected readonly categories = authorityCategoryOptions(
    this.i18n.t.bind(this.i18n),
    'mark-citation-category'
  );
  protected readonly max = MAX_ENTRY;

  protected mark(all: boolean) {
    if (!this.long().trim()) return;
    const mark = { long: this.long(), short: this.short(), category: +this.category() };
    if (this.references.markAuthority(mark, all)) this.closed.emit();
  }
}
