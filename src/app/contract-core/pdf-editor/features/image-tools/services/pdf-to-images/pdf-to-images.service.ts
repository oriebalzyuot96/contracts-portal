import { computed, inject, Injectable, signal } from '@angular/core';
import { yieldToUi } from '../../../editor-port/event-loop.util';
import { parsePageRange } from '../../../editor-port/page-range.util';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { zipFiles } from '../../../split-bookmarks/split-zip';
import type { ZipEntry } from '../../../../types/split-bookmarks.types';
import { ImageExportFormat } from '../../../../enums/image-tools-image-export-format.enum';
import { ImageToolStage } from '../../../../enums/image-tools-image-tool-stage.enum';
import { PageScope } from '../../../../enums/image-tools-page-scope.enum';
import { FILE_SAVER } from '../../file-saver';
import { pageImageNames, zipFileName } from '../../file-names.util';
import type { PageRasterSession, ToolProgress } from '../../../../types/image-tools.types';
import { PAGE_RASTERIZER } from '../../../../constants/image-tools-4.constants';
import { rasterScale } from '../../raster-scale.util';
import { MAX_EXPORT_PAGES } from '../../../../constants/image-tools-10.constants';

const MIME: Readonly<Record<ImageExportFormat, string>> = {
  [ImageExportFormat.Png]: 'image/png',
  [ImageExportFormat.Jpg]: 'image/jpeg',
};

/**
 * Pages of the open document saved as PNG or JPG pictures: one at a time, each canvas released
 * before the next, so a long document does not fill the memory. One picture is saved as a file,
 * several together as a ZIP. The open document is never changed.
 */
@Injectable()
export class PdfToImagesService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly rasterizer = inject(PAGE_RASTERIZER);
  private readonly saveFile = inject(FILE_SAVER);
  private run = 0;

  readonly scope = signal<PageScope>(PageScope.Current);
  readonly rangeText = signal('');
  readonly format = signal<ImageExportFormat>(ImageExportFormat.Png);
  readonly quality = signal(0.9);
  readonly dpi = signal(150);
  readonly stage = signal<ImageToolStage>(ImageToolStage.Ready);
  readonly progress = signal<ToolProgress | null>(null);
  /** Pages drawn at a lower resolution than asked, because they are very large. */
  readonly loweredPages = signal(0);
  readonly savedCount = signal(0);

  readonly busy = computed(
    () => this.stage() === ImageToolStage.Working || this.stage() === ImageToolStage.Zipping
  );
  /** The pages the choice names (0-based), or null when the range typed cannot be used. */
  readonly selection = computed((): number[] | null => {
    const count = this.host.pagesCount();
    switch (this.scope()) {
      case PageScope.Current:
        return count ? [Math.min(this.host.currentPage(), count - 1)] : [];
      case PageScope.All:
        return Array.from({ length: count }, (_, index) => index);
      default:
        return this.rangeText().trim() ? parsePageRange(this.rangeText(), count) : null;
    }
  });
  readonly pages = computed(() => (this.selection() ?? []).slice(0, MAX_EXPORT_PAGES));
  readonly capped = computed(() => (this.selection()?.length ?? 0) > MAX_EXPORT_PAGES);
  readonly rangeInvalid = computed(() => this.scope() === PageScope.Range && !this.selection());
  readonly canExport = computed(() => this.pages().length > 0 && !this.busy());

  /** Starts over for the document now open. */
  open(): void {
    this.run++;
    this.progress.set(null);
    this.loweredPages.set(0);
    this.stage.set(ImageToolStage.Ready);
  }

  /** Draws the chosen pages and downloads them. */
  async export(): Promise<boolean> {
    if (!this.canExport()) return false;
    const run = ++this.run;
    const pages = this.pages();
    const format = this.format();
    this.stage.set(ImageToolStage.Working);
    this.progress.set({ value: 0, max: pages.length });
    this.loweredPages.set(0);
    let session: PageRasterSession | null = null;
    try {
      const bytes = await this.host.documentBytes();
      if (!bytes) throw new Error('No document is open');
      session = await this.rasterizer.open(bytes);
      const total = this.host.pagesCount();
      const extension = format === ImageExportFormat.Png ? 'png' : 'jpg';
      const names = pageImageNames(
        this.host.fileName(),
        pages.map(page => page + 1),
        total,
        extension
      );
      const entries: ZipEntry[] = [];
      let lowered = 0;
      for (const [index, page] of pages.entries()) {
        this.progress.set({ value: index, max: pages.length });
        await yieldToUi();
        if (run !== this.run) return false;
        const size = await session.pageSize(page);
        const { scale, limited } = rasterScale(this.dpi(), size.width, size.height);
        if (limited) this.loweredPages.set(++lowered);
        const raster = await session.render(page, { scale, format, quality: this.quality() });
        if (run !== this.run) return false;
        entries.push({ name: names[index], bytes: raster.bytes });
      }
      if (entries.length === 1) {
        this.saveFile(entries[0].bytes, entries[0].name, MIME[format]);
      } else {
        this.stage.set(ImageToolStage.Zipping);
        this.progress.set({ value: 0, max: 100 });
        const zip = await zipFiles(entries, share => {
          if (run === this.run) this.progress.set({ value: Math.round(share * 100), max: 100 });
        });
        if (run !== this.run) return false;
        this.saveFile(zip, zipFileName(this.host.fileName(), 'images'), 'application/zip');
      }
      this.savedCount.set(entries.length);
      this.finish(ImageToolStage.Done);
      return true;
    } catch {
      if (run === this.run) this.finish(ImageToolStage.Failed);
      return false;
    } finally {
      session?.close();
    }
  }

  /** Stops the export under way; the pages drawn so far are dropped. */
  cancel(): void {
    if (!this.busy()) return;
    this.run++;
    this.finish(ImageToolStage.Cancelled);
  }

  private finish(stage: ImageToolStage): void {
    this.progress.set(null);
    this.stage.set(stage);
  }
}
