import { computed, inject, Injectable, signal } from '@angular/core';
import { TaskStatus } from '../../../../enums/editor-port-task-status.enum';
import { isRtlLanguage } from '../../../editor-port/event-loop.util';
import { copyFileName } from '../../../editor-port/file-delivery.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { NUpOrder } from '../../../../enums/n-up-order.enum';
import { PagesPerSheet } from '../../../../enums/n-up-pages-per-sheet.enum';
import { SheetOrientation } from '../../../../enums/n-up-sheet-orientation.enum';
import { SheetSize } from '../../../../enums/n-up-sheet-size.enum';
import { effectivePerSheet, planSheets } from '../../n-up-layout.util';
import { writeNUp } from '../../n-up-writer';
import type { NUpSettings, SheetPlan } from '../../../../types/n-up.types';
import { N_UP_MAX_SPACING } from '../../../../constants/n-up-2.constants';
/** Pages-per-sheet settings, the sheets they give, and writing them as a copy of the document. */
@Injectable()
export class NUpService {
  private readonly host = inject(PDF_FEATURE_HOST);

  readonly settings = signal<NUpSettings>({
    perSheet: PagesPerSheet.Two,
    order: NUpOrder.Rows,
    rightToLeft: isRtlLanguage(this.host.lang()),
    size: SheetSize.A4,
    orientation: SheetOrientation.Auto,
    margin: 18,
    gap: 9,
    borders: true,
  });
  readonly status = signal<TaskStatus>(TaskStatus.Idle);

  readonly sheets = computed<SheetPlan[]>(() =>
    planSheets(this.host.pagesCount(), this.settings())
  );
  /** The sheet the page being looked at lands on, for the preview. */
  readonly previewIndex = computed(() => {
    const current = this.host.currentPage();
    const index = this.sheets().findIndex(sheet => sheet.cells.some(cell => cell.page === current));
    return Math.max(0, index);
  });
  readonly preview = computed<SheetPlan | null>(() => this.sheets()[this.previewIndex()] ?? null);
  readonly perSheet = computed(() => effectivePerSheet(this.settings()));
  readonly canCreate = computed(
    () => this.sheets().length > 0 && this.status() !== TaskStatus.Working
  );

  patch(change: Partial<NUpSettings>): void {
    const clamp = (value: number): number =>
      Math.min(N_UP_MAX_SPACING, Math.max(0, Number.isFinite(value) ? value : 0));
    this.settings.update(current => {
      const next = { ...current, ...change };
      return { ...next, margin: clamp(next.margin), gap: clamp(next.gap) };
    });
    if (this.status() !== TaskStatus.Working) this.status.set(TaskStatus.Idle);
  }

  /** Writes the sheets as a new file and hands it over; the open document is not changed. */
  async createCopy(): Promise<boolean> {
    if (!this.canCreate()) return false;
    this.status.set(TaskStatus.Working);
    try {
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new Error('No document is open');
      const out = await writeNUp(bytes, this.sheets(), this.settings().borders);
      const suffix =
        this.settings().order === NUpOrder.Booklet ? 'booklet' : `${this.perSheet()}-up`;
      this.host.saveFile(out, copyFileName(this.host.fileName(), suffix));
      this.status.set(TaskStatus.Done);
      return true;
    } catch {
      this.status.set(TaskStatus.Failed);
      return false;
    }
  }
}
