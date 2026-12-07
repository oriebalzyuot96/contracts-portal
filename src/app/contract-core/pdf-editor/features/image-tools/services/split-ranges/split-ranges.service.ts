import { computed, inject, Injectable, signal } from '@angular/core';
import { PdfDocument } from '@contract-core/pdf-library/document';
import { PdfEncryptedError } from '@contract-core/pdf-library/errors';
import { savePagesAsPdf } from '@contract-core/pdf-library/split';
import { yieldToUi } from '../../../editor-port/event-loop.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import type { ZipEntry } from '../../../../types/split-bookmarks.types';
import { zipFiles } from '../../../split-bookmarks/split-zip';
import { ImageToolStage } from '../../../../enums/image-tools-image-tool-stage.enum';
import { SplitMode } from '../../../../enums/image-tools-split-mode.enum';
import { ToolBlock } from '../../../../enums/image-tools-tool-block.enum';
import { zipFileName } from '../../file-names.util';
import { FILE_SAVER } from '../../file-saver';
import type { SplitSettings, ToolProgress } from '../../../../types/image-tools.types';
import { DEFAULT_SPLIT_PATTERN } from '../../../../constants/image-tools.constants';
import { planSplit } from '../../split-plan.util';

const PDF_MIME = 'application/pdf';

/**
 * Splitting the open document by page ranges (`1-3, 4-6, 7-`), every N pages, or one file per
 * page: the files with their pages and names (from a pattern with `{name}` and `{n}`), and
 * downloading each alone or all in one ZIP. The parts are new files and do not carry the
 * original's digital signatures; the open document is never changed.
 */
@Injectable()
export class SplitRangesService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly saveFile = inject(FILE_SAVER);
  private run = 0;
  private document: PdfDocument | null = null;

  readonly mode = signal<SplitMode>(SplitMode.Ranges);
  readonly ranges = signal('');
  readonly every = signal(2);
  readonly pattern = signal(DEFAULT_SPLIT_PATTERN);
  readonly stage = signal<ImageToolStage>(ImageToolStage.Preparing);
  readonly blocked = signal<ToolBlock | null>(null);
  readonly signed = signal(false);
  readonly progress = signal<ToolProgress | null>(null);
  readonly lastFile = signal('');

  private readonly plan = computed(() => {
    const settings: SplitSettings = {
      ranges: this.ranges(),
      every: this.every(),
      pattern: this.pattern(),
    };
    return planSplit(this.mode(), settings, this.host.pagesCount(), this.host.fileName());
  });
  readonly files = computed(() => this.plan().files);
  /** Why the ranges or the number cannot be used; null when they can (or nothing is typed yet). */
  readonly problem = computed(() => {
    const { parse } = this.plan();
    return this.mode() === SplitMode.Ranges && !this.ranges().trim() ? null : parse.problem;
  });
  readonly problemToken = computed(() => this.plan().parse.token);
  readonly busy = computed(
    () =>
      this.stage() === ImageToolStage.Preparing ||
      this.stage() === ImageToolStage.Working ||
      this.stage() === ImageToolStage.Zipping
  );
  readonly canSave = computed(() => this.files().length > 0 && !this.busy() && !!this.document);

  /** Reads the document now open. */
  async open(): Promise<void> {
    this.release();
    const run = ++this.run;
    this.stage.set(ImageToolStage.Preparing);
    this.blocked.set(null);
    try {
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new Error('No document is open');
      const document = await PdfDocument.load(bytes, { updateMetadata: false });
      if (document.isEncrypted) throw new PdfEncryptedError();
      if (run !== this.run) return;
      this.document = document;
      this.signed.set(document.isSigned());
      this.stage.set(ImageToolStage.Ready);
    } catch (error) {
      if (run !== this.run) return;
      this.blocked.set(
        error instanceof PdfEncryptedError ? ToolBlock.Protected : ToolBlock.Unreadable
      );
      this.stage.set(ImageToolStage.Blocked);
    }
  }

  /** Downloads one file of the split as a PDF. */
  async downloadPart(index: number): Promise<boolean> {
    const file = this.files()[index];
    const document = this.document;
    if (!file || !document || this.busy()) return false;
    const run = ++this.run;
    this.stage.set(ImageToolStage.Working);
    try {
      const bytes = await savePagesAsPdf(document, file.pages);
      if (run !== this.run) return false;
      this.saveFile(bytes, file.fileName, PDF_MIME);
      this.lastFile.set(file.fileName);
      this.stage.set(ImageToolStage.Done);
      return true;
    } catch {
      if (run === this.run) this.stage.set(ImageToolStage.Failed);
      return false;
    }
  }

  /** Writes every file and downloads them together as one ZIP (a single file as a PDF). */
  async downloadAll(): Promise<boolean> {
    const document = this.document;
    const files = this.files();
    if (!document || !files.length || this.busy()) return false;
    const run = ++this.run;
    this.stage.set(ImageToolStage.Working);
    try {
      const entries: ZipEntry[] = [];
      for (const [index, file] of files.entries()) {
        this.progress.set({ value: index, max: files.length });
        await yieldToUi();
        if (run !== this.run) return false;
        entries.push({ name: file.fileName, bytes: await savePagesAsPdf(document, file.pages) });
      }
      if (entries.length === 1) {
        this.saveFile(entries[0].bytes, entries[0].name, PDF_MIME);
      } else {
        this.stage.set(ImageToolStage.Zipping);
        this.progress.set({ value: 0, max: 100 });
        const zip = await zipFiles(entries, share => {
          if (run === this.run) this.progress.set({ value: Math.round(share * 100), max: 100 });
        });
        if (run !== this.run) return false;
        this.saveFile(zip, zipFileName(this.host.fileName(), 'parts'), 'application/zip');
      }
      this.progress.set(null);
      this.stage.set(ImageToolStage.Done);
      return true;
    } catch {
      if (run === this.run) {
        this.progress.set(null);
        this.stage.set(ImageToolStage.Failed);
      }
      return false;
    }
  }

  /** Stops the work under way; whatever it would have produced is dropped. */
  cancel(): void {
    if (this.stage() !== ImageToolStage.Working && this.stage() !== ImageToolStage.Zipping) return;
    this.run++;
    this.progress.set(null);
    this.stage.set(ImageToolStage.Cancelled);
  }

  /** Drops the document; call when the panel closes. */
  release(): void {
    this.run++;
    this.document = null;
    this.progress.set(null);
  }
}
