import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { MatIconModule } from '@angular/material/icon';
import { TranslatePipe } from '@ngx-translate/core';
import { PageLabelStyle } from '@contract-core/pdf-library/interactive';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { LabelIssue } from '../../../../enums/page-numbering-label-issue.enum';
import type { LabelRow } from '../../../../types/page-numbering.types';
import { LABEL_STYLE_KEYS, LABEL_STYLES } from '../../../../constants/page-numbering-2.constants';
import { NumberingCommitService } from '../../services/numbering-commit/numbering-commit.service';
import { PageLabelsService } from '../../services/page-labels/page-labels.service';
import { parseWholeNumber } from '../../whole-number.util';
import type { NumberColumn } from '../../../../types/page-numbering-number-column.types';
/**
 * The logical page labels: ranges of pages numbered in roman numerals, numbers or letters with an
 * optional prefix, as a reader shows them (i, ii, iii ... 1, 2, 3 ... A-1).
 */
@Component({
  selector: 'dc-pdf-labels-tab',
  imports: [TranslatePipe, MatIconModule],
  templateUrl: './labels-tab.component.html',
  styleUrl: './labels-tab.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
})
export class LabelsTabComponent {
  protected readonly service = inject(PageLabelsService);
  protected readonly commit = inject(NumberingCommitService);
  private readonly host = inject(PDF_FEATURE_HOST);

  protected readonly styles = LABEL_STYLES;
  protected readonly styleKeys = LABEL_STYLE_KEYS;
  protected readonly total = this.host.pagesCount;
  private readonly issueKeys: Readonly<Record<LabelIssue, string>> = {
    [LabelIssue.FirstPage]: 'PDF_EDITOR_LABELS_ISSUE_FIRST',
    [LabelIssue.Order]: 'PDF_EDITOR_LABELS_ISSUE_ORDER',
    [LabelIssue.OutOfRange]: 'PDF_EDITOR_LABELS_ISSUE_RANGE',
    [LabelIssue.Start]: 'PDF_EDITOR_LABELS_ISSUE_START',
  };
  /** What is typed in the number boxes, kept as typed while it still means the row's number. */
  private readonly typed = signal<Readonly<Record<string, string>>>({});

  protected readonly issueKey = computed(() => {
    const issue = this.service.issue();
    return issue ? this.issueKeys[issue] : null;
  });

  constructor() {
    void this.service.load();
  }

  protected shown(row: LabelRow, column: NumberColumn): string {
    const text = this.typed()[`${row.id}:${column}`];
    return text !== undefined && (parseWholeNumber(text) ?? 0) === row[column]
      ? text
      : String(row[column]);
  }

  protected valueOf(event: Event): string {
    return (event.target as HTMLInputElement).value;
  }

  protected setNumber(row: LabelRow, column: NumberColumn, event: Event): void {
    const text = this.valueOf(event);
    this.typed.update(current => ({ ...current, [`${row.id}:${column}`]: text }));
    this.service.patchRow(row.id, { [column]: parseWholeNumber(text) ?? 0 });
  }

  protected setPrefix(row: LabelRow, event: Event): void {
    this.service.patchRow(row.id, { prefix: this.valueOf(event) });
  }

  protected setStyle(row: LabelRow, event: Event): void {
    const style: PageLabelStyle | undefined = this.styles.find(
      item => item === this.valueOf(event)
    );
    if (style) this.service.patchRow(row.id, { style });
  }

  protected apply(): void {
    void this.service.apply();
  }
}
