import { ChangeDetectionStrategy, Component, computed, inject, output, signal } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { EditorCommandsService } from '../../../core/services/editor-commands/editor-commands.service';
import { EditorSessionService } from '../../../core/services/editor-session/editor-session.service';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { SortKind } from '../../../engine/table-sort';
import { Button } from '../../../shared/ui/button/button.component';
import { Checkbox } from '../../../shared/ui/checkbox/checkbox.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';

/** Sort table: the column to order the rows by, as text, numbers or dates, either way round. */
@Component({
  selector: 'dc-wce-sort-table-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Checkbox, Dialog, Dropdown, Segmented, TranslatePipe],
  templateUrl: './sort-table-dialog.component.html',
  styleUrl: './insert-dialogs.scss',
})
export class SortTableDialog {
  readonly closed = output<void>();
  private readonly session = inject(EditorSessionService);
  private readonly commands = inject(EditorCommandsService);
  private readonly i18n = inject(I18nService);
  private readonly t = this.i18n.t.bind(this.i18n);

  private readonly info = this.session.editor!.tableSortInfo();
  protected readonly column = signal(this.info?.column ?? 0);
  protected readonly kind = signal(SortKind.Text);
  protected readonly ascending = signal(true);
  protected readonly header = signal(this.info?.heading ?? false);

  protected readonly columnOptions: DropdownOption<number>[] = Array.from(
    { length: this.info?.columns ?? 1 },
    (_, i) => ({
      value: i,
      label: this.t('WORD_EDITOR_TABLE_SORT_COLUMN', { n: i + 1 }),
      testId: 'sort-column-' + i,
    })
  );
  protected readonly kindOptions: SegmentOption<SortKind>[] = [
    { value: SortKind.Text, label: this.t('WORD_EDITOR_TABLE_SORT_TEXT'), testId: 'sort-text' },
    { value: SortKind.Number, label: this.t('WORD_EDITOR_TABLE_SORT_NUMBER'), testId: 'sort-number' },
    { value: SortKind.Date, label: this.t('WORD_EDITOR_TABLE_SORT_DATE'), testId: 'sort-date' },
  ];
  protected readonly orderOptions: SegmentOption<boolean>[] = [
    { value: true, label: this.t('WORD_EDITOR_TABLE_SORT_ASC'), testId: 'sort-asc' },
    { value: false, label: this.t('WORD_EDITOR_TABLE_SORT_DESC'), testId: 'sort-desc' },
  ];
  protected readonly spec = computed(() => ({
    column: this.column(),
    kind: this.kind(),
    ascending: this.ascending(),
    header: this.header(),
  }));

  protected apply(): void {
    this.commands.sortTable(this.spec());
    this.closed.emit();
  }
}
