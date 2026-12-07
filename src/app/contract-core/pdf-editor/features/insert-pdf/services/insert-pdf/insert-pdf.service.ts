import { computed, inject, Injectable, signal } from '@angular/core';
import { FeaturePanel } from '../../../../enums/editor-port-feature-panel.enum';
import { FeaturePanelsService } from '../../../editor-port/feature-panels.service';
import { ImageToolStage } from '../../../../enums/image-tools-image-tool-stage.enum';
import { ToolBlock } from '../../../../enums/image-tools-tool-block.enum';
import { PAGE_EDITOR } from '../../../../constants/image-tools-2.constants';
import { InsertPdfScope } from '../../../../enums/pdf-scope.enum';
import { checkInsertSource, extractSourcePages, pickPages } from '../../insert-pdf-pages.util';
import type { InsertPdfSource, PagePick } from '../../../../types/insert-pdf.types';

const NO_PICK: PagePick = { pages: null, problem: null, token: '' };

/**
 * Pages from another PDF: the file the person chose at a + between pages, which of its pages go
 * in (all, or the ones typed), and the insert itself as one editor step. Only the page count is
 * read up front; the chosen pages are copied when the person confirms.
 */
@Injectable()
export class InsertPdfService {
  private readonly panels = inject(FeaturePanelsService);
  private readonly editPages = inject(PAGE_EDITOR);
  private run = 0;

  readonly fileName = signal('');
  /** Where the pages go: a 0-based index in the open document. */
  readonly at = signal(0);
  readonly source = signal<InsertPdfSource | null>(null);
  readonly stage = signal<ImageToolStage>(ImageToolStage.Ready);
  readonly blocked = signal<ToolBlock | null>(null);
  readonly scope = signal<InsertPdfScope>(InsertPdfScope.All);
  readonly ranges = signal('');

  readonly pick = computed<PagePick>(() => {
    const source = this.source();
    if (!source || this.scope() === InsertPdfScope.All) return NO_PICK;
    return pickPages(this.ranges(), source.pages);
  });
  /** How many pages the insert adds as things stand. */
  readonly count = computed(() => {
    const source = this.source();
    if (!source) return 0;
    return this.scope() === InsertPdfScope.All ? source.pages : (this.pick().pages?.length ?? 0);
  });
  readonly busy = computed(
    () => this.stage() === ImageToolStage.Preparing || this.stage() === ImageToolStage.Working
  );
  readonly canInsert = computed(
    () => !!this.source() && !this.blocked() && this.count() > 0 && !this.busy()
  );

  /** Opens the dialog for `file`, to be inserted at `at` (0-based), and reads its page count. */
  async choose(file: File, at: number): Promise<void> {
    const run = ++this.run;
    this.clear();
    this.fileName.set(file.name);
    this.at.set(at);
    this.stage.set(ImageToolStage.Preparing);
    this.panels.show(FeaturePanel.InsertPdf);
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const check = await checkInsertSource(bytes);
      if (run !== this.run) return;
      if (check.block) return this.block(check.block);
      this.source.set({ bytes, pages: check.pages, repaired: check.repaired });
      this.stage.set(ImageToolStage.Ready);
    } catch {
      if (run === this.run) this.block(ToolBlock.Unreadable);
    }
  }

  /**
   * Inserts the chosen pages and closes the dialog. The editor makes the change, with its own
   * signature question, field shifting, undo step and failure notice.
   */
  async insert(): Promise<boolean> {
    const source = this.source();
    if (!source || !this.canInsert()) return false;
    const at = this.at();
    const run = ++this.run;
    const pages = this.scope() === InsertPdfScope.Pages ? this.pick().pages : null;
    this.stage.set(ImageToolStage.Working);
    let bytes: Uint8Array;
    try {
      bytes = pages ? await extractSourcePages(source.bytes, pages) : source.bytes;
    } catch {
      if (run === this.run) this.stage.set(ImageToolStage.Failed);
      return false;
    }
    if (run !== this.run) return false;
    this.release();
    this.panels.close();
    return this.editPages({
      kind: 'insertPdf',
      at,
      bytes,
      pages: pages?.length ?? source.pages,
    });
  }

  /** Forgets the file (the dialog closed). */
  release(): void {
    this.run++;
    this.clear();
  }

  private clear(): void {
    this.source.set(null);
    this.fileName.set('');
    this.blocked.set(null);
    this.scope.set(InsertPdfScope.All);
    this.ranges.set('');
    this.stage.set(ImageToolStage.Ready);
  }

  private block(reason: ToolBlock): void {
    this.blocked.set(reason);
    this.stage.set(ImageToolStage.Blocked);
  }
}
