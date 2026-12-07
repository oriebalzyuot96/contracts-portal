import { computed, inject, Injectable, signal } from '@angular/core';
import { PageLabelStyle } from '@contract-core/pdf-library/interactive';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { NumberingResult } from '../../../../enums/page-numbering-numbering-result.enum';
import type { LabelRow } from '../../../../types/page-numbering.types';
import { readNumbering, writePageLabels } from '../../numbering-writer';
import { frontMatterRows, labelIssue, previewLabels } from '../../page-labels.util';
import { DEFAULT_LABEL_ROW } from '../../../../constants/page-numbering-2.constants';
import { NumberingCommitService } from '../numbering-commit/numbering-commit.service';

const APPLIED_NOTICE = 'PDF_EDITOR_LABELS_APPLIED';
const PREVIEW_LIMIT = 40;

/** The logical page labels (i, ii, 1, 2, A-1 ...) of the document, edited as ranges. */
@Injectable()
export class PageLabelsService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly commit = inject(NumberingCommitService);

  readonly rows = signal<LabelRow[]>([DEFAULT_LABEL_ROW]);
  readonly readFailed = signal(false);
  private loadedRevision = -1;
  private lastId = 1;

  readonly issue = computed(() => labelIssue(this.rows(), this.host.pagesCount()));
  /** The label of each page from the first, as many as the preview shows. */
  readonly preview = computed(() =>
    this.issue() ? [] : previewLabels(this.rows(), this.host.pagesCount()).slice(0, PREVIEW_LIMIT)
  );
  readonly previewCut = computed(() => this.host.pagesCount() > PREVIEW_LIMIT);
  readonly canApply = computed(() => this.host.canEdit() && !this.issue() && !this.commit.working);

  /** Reads the document's labels, once for each version of the document. */
  async load(): Promise<void> {
    const revision = this.host.documentRevision();
    if (revision === this.loadedRevision) return;
    this.loadedRevision = revision;
    this.readFailed.set(false);
    try {
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new Error('No document is open');
      const { labels } = await readNumbering(bytes);
      this.lastId = labels.length;
      this.rows.set(labels);
    } catch {
      this.readFailed.set(true);
      this.rows.set([DEFAULT_LABEL_ROW]);
    }
  }

  patchRow(id: number, change: Partial<Omit<LabelRow, 'id'>>): void {
    this.rows.update(rows => rows.map(row => (row.id === id ? { ...row, ...change } : row)));
    this.commit.reset();
  }

  /** A new range starting on the page being looked at, or the one after the last range. */
  addRow(): void {
    const rows = this.rows();
    const last = rows[rows.length - 1];
    const current = this.host.currentPage() + 1;
    const startPage = current > last.startPage ? current : last.startPage + 1;
    this.rows.set([
      ...rows,
      { id: ++this.lastId, startPage, style: PageLabelStyle.Decimal, prefix: '', start: 1 },
    ]);
    this.commit.reset();
  }

  removeRow(id: number): void {
    this.rows.update(rows => rows.filter(row => row.id !== id));
    this.commit.reset();
  }

  /** Roman numerals up to the page before the one being looked at, then decimal from it. */
  useFrontMatter(): void {
    const front = Math.max(1, this.host.currentPage());
    this.lastId = 2;
    this.rows.set(frontMatterRows(front));
    this.commit.reset();
  }

  async apply(): Promise<NumberingResult> {
    const rows = this.rows();
    if (!this.canApply()) return NumberingResult.Declined;
    const result = await this.commit.run(
      (bytes, allowBreaking) => writePageLabels(bytes, rows, allowBreaking),
      APPLIED_NOTICE
    );
    if (result === NumberingResult.Done) this.loadedRevision = -1;
    return result;
  }
}
