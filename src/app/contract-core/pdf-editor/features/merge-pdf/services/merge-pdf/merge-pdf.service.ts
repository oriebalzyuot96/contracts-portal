import { computed, inject, Injectable, signal } from '@angular/core';
import { checkUpload, UPLOAD_RULES } from 'src/app/shared/utils/upload-check.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { ImageToolStage } from '../../../../enums/image-tools-image-tool-stage.enum';
import { ToolBlock } from '../../../../enums/image-tools-tool-block.enum';
import { PAGE_EDITOR } from '../../../../constants/image-tools-2.constants';
import { checkInsertSource } from '../../../insert-pdf/insert-pdf-pages.util';
import { MergeFileState } from '../../../../enums/pdf-merge-file-state.enum';
import { MergePlacement } from '../../../../enums/pdf-merge-placement.enum';
import { combineFiles } from '../../merge-pdf-files.util';
import {
  insertionIndex,
  mergeableFiles,
  moveFile,
  pageNumberFrom,
  skippedFiles,
} from '../../merge-pdf-list.util';
import type { MergePdfFile } from '../../../../types/merge-pdf.types';
import { MAX_MERGE_FILES } from '../../../../constants/merge-pdf.constants';
/**
 * Several PDFs added to the open document in one step: the files the person chose (each read
 * only for its page count and protection, never drawn), their order, where they go, and the
 * insert itself, which the editor makes as one undoable page edit.
 */
@Injectable()
export class MergePdfService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly editPages = inject(PAGE_EDITOR);
  private nextId = 0;
  private run = 0;

  readonly files = signal<readonly MergePdfFile[]>([]);
  readonly placement = signal<MergePlacement>(MergePlacement.End);
  /** The page typed for "after page", as typed. */
  readonly afterPageText = signal('');
  readonly stage = signal<ImageToolStage>(ImageToolStage.Ready);
  /** Files left off the list because it was full. */
  readonly overLimit = signal(0);
  /** What the person last did to the list, for screen readers. */
  readonly announcement = signal('');

  readonly pageCount = computed(() => this.host.pagesCount());
  readonly reading = computed(() =>
    this.files().some(file => file.state === MergeFileState.Reading)
  );
  readonly mergeable = computed(() => mergeableFiles(this.files()));
  readonly skipped = computed(() => skippedFiles(this.files()).length);
  readonly totalPages = computed(() =>
    this.mergeable().reduce((sum, file) => sum + file.pages, 0)
  );
  readonly afterPage = computed(() => pageNumberFrom(this.afterPageText(), this.pageCount()));
  readonly afterPageInvalid = computed(
    () => this.placement() === MergePlacement.AfterPage && this.afterPage() === null
  );
  readonly at = computed(() =>
    insertionIndex(this.placement(), this.afterPage(), this.pageCount())
  );
  readonly busy = computed(() => this.stage() === ImageToolStage.Working);
  readonly canMerge = computed(
    () =>
      this.host.canEdit() &&
      this.mergeable().length > 0 &&
      !this.reading() &&
      !this.busy() &&
      this.at() !== null
  );

  /** Starts a fresh list; "after page" starts at the page being looked at. */
  open(): void {
    this.dispose();
    this.placement.set(MergePlacement.End);
    this.afterPageText.set(String(Math.min(this.pageCount(), this.host.currentPage() + 1) || 1));
    this.stage.set(ImageToolStage.Ready);
  }

  /** Forgets the files. */
  dispose(): void {
    this.run++;
    this.files.set([]);
    this.overLimit.set(0);
    this.announcement.set('');
  }

  /** Adds the chosen files to the end of the list and reads each one's page count. */
  async addFiles(chosen: readonly File[]): Promise<void> {
    if (!chosen.length || this.busy()) return;
    const run = this.run;
    const room = Math.max(0, MAX_MERGE_FILES - this.files().length);
    const taken = chosen.slice(0, room);
    this.overLimit.set(chosen.length - taken.length);
    const rows = taken.map(file => ({
      file,
      row: {
        id: `merge-${this.nextId++}`,
        name: file.name,
        state: MergeFileState.Reading,
        pages: 0,
        repaired: false,
        bytes: null,
      } satisfies MergePdfFile,
    }));
    this.files.update(list => [...list, ...rows.map(item => item.row)]);
    for (const { file, row } of rows) {
      const read = await this.read(file);
      if (run !== this.run) return;
      this.files.update(list =>
        list.map(item => (item.id === row.id ? { ...item, ...read } : item))
      );
    }
  }

  private async read(file: File): Promise<Partial<MergePdfFile>> {
    try {
      if (await checkUpload(file, UPLOAD_RULES.pdf)) return { state: MergeFileState.Unreadable };
      const bytes = new Uint8Array(await file.arrayBuffer());
      const check = await checkInsertSource(bytes);
      if (check.block === ToolBlock.Protected)
        return { state: MergeFileState.Protected, pages: check.pages };
      if (check.block) return { state: MergeFileState.Unreadable };
      return {
        state: MergeFileState.Ready,
        pages: check.pages,
        repaired: check.repaired,
        bytes,
      };
    } catch {
      return { state: MergeFileState.Unreadable };
    }
  }

  /** Moves a file `by` places up (negative) or down the list. */
  move(id: string, by: number): void {
    const from = this.files().findIndex(file => file.id === id);
    if (from >= 0) this.moveTo(id, from + by);
  }

  /** Puts a file at position `to` (0-based) of the list. */
  moveTo(id: string, to: number): void {
    const before = this.files();
    const after = moveFile(before, id, to);
    if (after === before) return;
    this.files.set(after);
    const index = after.findIndex(file => file.id === id);
    this.announcement.set(`${after[index].name}: ${index + 1} / ${after.length}`);
  }

  remove(id: string): void {
    const gone = this.files().find(file => file.id === id);
    this.files.update(list => list.filter(file => file.id !== id));
    if (gone) this.announcement.set(gone.name);
  }

  /**
   * Adds the files' pages, in list order, where the person chose, as one editor step (with its
   * own signature question, field shifting, undo step and failure notice). Files that cannot be
   * read are left out.
   */
  async merge(): Promise<boolean> {
    const at = this.at();
    const files = this.mergeable();
    if (!this.canMerge() || at === null) return false;
    const run = ++this.run;
    this.stage.set(ImageToolStage.Working);
    let bytes: Uint8Array;
    try {
      bytes = await combineFiles(files);
    } catch {
      if (run === this.run) this.stage.set(ImageToolStage.Failed);
      return false;
    }
    if (run !== this.run) return false;
    const pages = files.reduce((sum, file) => sum + file.pages, 0);
    const done = await this.editPages({ kind: 'insertPdf', at, bytes, pages });
    if (run !== this.run) return done;
    this.stage.set(done ? ImageToolStage.Done : ImageToolStage.Ready);
    return done;
  }
}
