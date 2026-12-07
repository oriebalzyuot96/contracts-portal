import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { TranslatePipe } from '@ngx-translate/core';
import { I18nService } from '../../../core/services/i18n/i18n.service';
import { MailMergeService } from '../../../core/services/mail-merge/mail-merge.service';
import { DATA_FILE_ACCEPT } from '../../../engine/merge/data-source';
import { MergeOutput } from '../../../engine/merge/merge.enum';
import { VariableError } from '../../../engine/variables.enum';
import { VARIABLE_ERROR_LABELS } from '../../../shared/constants/variable-labels.constants';
import { Button } from '../../../shared/ui/button/button.component';
import { Dialog } from '../../../shared/ui/dialog/dialog.component';
import { Dropdown } from '../../../shared/ui/dropdown/dropdown.component';
import { DropdownOption } from '../../../shared/ui/dropdown/dropdown.types';
import { FileButton } from '../../../shared/ui/file-button/file-button.component';
import { IconButton } from '../../../shared/ui/icon-button/icon-button.component';
import { ProgressRing } from '../../../shared/ui/progress-ring/progress-ring.component';
import { Segmented } from '../../../shared/ui/segmented/segmented.component';
import { SegmentOption } from '../../../shared/ui/segmented/segmented.types';

/** The dropdown value for "leave this placeholder as it is". */
const UNUSED = -1;

/**
 * Mail merge: a CSV or Excel file of records, the column that fills each placeholder, a look at
 * every record before generating, and one contract per record as separate files or one document.
 */
@Component({
  selector: 'dc-wce-mail-merge-dialog',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [Button, Dialog, Dropdown, FileButton, IconButton, ProgressRing, Segmented, TranslatePipe],
  templateUrl: './mail-merge-dialog.component.html',
  styleUrl: './mail-merge-dialog.component.scss',
})
export class MailMergeDialog {
  protected readonly merge = inject(MailMergeService);
  private readonly i18n = inject(I18nService);
  protected readonly accept = DATA_FILE_ACCEPT;
  protected readonly Output = MergeOutput;
  protected readonly UNUSED = UNUSED;

  protected readonly columns = computed<DropdownOption<number>[]>(() => [
    { value: UNUSED, label: this.i18n.t('WORD_EDITOR_MERGE_NOT_USED'), testId: 'merge-col-none' },
    ...(this.merge.table()?.columns ?? []).map((label, value) => ({ value, label, testId: `merge-col-${value}` })),
  ]);

  protected readonly outputs: SegmentOption<MergeOutput>[] = [
    { value: MergeOutput.Files, label: this.i18n.t('WORD_EDITOR_MERGE_OUT_FILES'), icon: 'copy', testId: 'merge-out-files' },
    { value: MergeOutput.Combined, label: this.i18n.t('WORD_EDITOR_MERGE_OUT_COMBINED'), icon: 'page', testId: 'merge-out-combined' },
  ];

  protected readonly count = computed(() => this.merge.table()?.rows.length ?? 0);
  protected readonly percent = computed(() => {
    const p = this.merge.progress();
    return p ? p.done / Math.max(1, p.total) : 0;
  });

  protected column(key: string): number {
    return this.merge.mapping()[key] ?? UNUSED;
  }

  protected setColumn(key: string, value: number): void {
    this.merge.setColumn(key, value === UNUSED ? null : value);
  }

  protected setName(value: number): void {
    this.merge.nameColumn.set(value === UNUSED ? null : value);
  }

  protected errorLabel(error: VariableError): string {
    return VARIABLE_ERROR_LABELS[error];
  }

  /** The next record after the shown one that breaks a rule, wrapping round to the first. */
  protected nextInvalid(): void {
    const bad = this.merge.invalidRecords();
    const at = this.merge.record();
    this.merge.show(bad.find(i => i > at) ?? bad[0]);
  }
}
