import { computed, inject, Injectable, signal } from '@angular/core';
import { OcrBatchStage } from '../../../../../ocr/enums/ocr-batch-stage.enum';
import { OcrDirection } from '../../../../../ocr/enums/ocr-direction.enum';
import { OcrDigitStyle } from '../../../../../ocr/enums/ocr-digit-style.enum';
import { OcrLanguage } from '../../../../../ocr/enums/ocr-language.enum';
import { OcrService } from '../../../../../ocr/services/ocr.service';
import type { OcrChart } from '../../../../../ocr/models/ocr-chart.model';
import type { OcrImage } from '../../../../../ocr/models/ocr-image.model';
import { defaultLayoutAnalyzer } from '../../../../../ocr/utils/ocr-default-analyzer.util';
import { OcrRegionKind } from '../../../../../ocr/enums/ocr-region-kind.enum';
import { ocrChartOverlay } from '../../ocr-chart-overlay';
import { ocrShapeOverlay } from '../../ocr-shape-overlay';
import { ocrTableOverlays } from '../../ocr-table-overlay';
import type { OcrTable } from '../../../../../ocr/models/ocr-table.model';
import type { OcrShape } from '../../../../../ocr/models/ocr-shape.model';
import type { PageOverlay } from '@contract-core/pdf-editor/models/page-ops-page-overlay.model';
import type { OcrPageResult } from '../../../../../ocr/models/ocr-page-result.model';
import { PAGE_EDIT_PORT } from '../../../../constants/page-cleanup-6.constants';
import { parsePageRange } from '../../../editor-port/page-range.util';
import { FeaturePanelsService } from '../../../editor-port/feature-panels.service';
import { PDF_FEATURE_HOST } from '../../../editor-port/pdf-feature-host.token';
import { TextFontFile } from '../../../../enums/text-replace-text-font-file.enum';
import { TEXT_FONT_LOADER } from '../../../text-replace/text-font-loader.token';
import { OcrPanelStatus } from '../../../../enums/ocr-panel-status.enum';
import { OcrScope } from '../../../../enums/ocr-scope.enum';
import { OcrExistingText } from '../../../../enums/ocr-existing-text.enum';
import { OCR_PAGE_SOURCE } from '../../../../../ocr/services/ocr-pdf-pages.service';
import type { OcrPageSession } from '../../../../../ocr/models/ocr-page-session.model';
import type { OcrResultMap } from '../../../../types/ocr-result-map.types';
import type { OcrWriteSummary } from '../../../../models/ocr-write-summary.model';
import { correctWord, reviewItems } from '../../ocr-review';
import { regionSummary } from '../../../../../ocr/utils/ocr-region-choices.util';
import type { OcrPdfPart } from '../../../../models/ocr-pdf-part.model';
import { withoutLinesIn } from '../../ocr-lines-outside';
import { inChartOrder, withoutGraphicMarks } from '../../ocr-graphic-text';
import type { OcrGraphicArea } from '../../../../models/ocr-graphic-area.model';
import { OcrChartType } from '../../../../../ocr/enums/ocr-chart-type.enum';
import { withoutRunningLines } from '../../../../../ocr/utils/ocr-without-running-lines.util';
import { ocrTextOverlays } from '../../ocr-text-layer';
import { REAL_TEXT_CHARACTERS } from '../../../../constants/ocr-pdf.constants';
import { PDF_OCR_WHOLE_DOC_FAST_PAGES } from '../../../../../shared/doc-scale.constants';

/**
 * Reads the chosen pages of the open document in the background, lets the person check the words
 * it was unsure of, then writes the text as an invisible layer over the page pictures as one
 * change that can be undone.
 */
@Injectable()
export class OcrPdfService {
  private readonly host = inject(PDF_FEATURE_HOST);
  private readonly port = inject(PAGE_EDIT_PORT);
  private readonly panels = inject(FeaturePanelsService);
  private readonly ocr = inject(OcrService);
  private readonly source = inject(OCR_PAGE_SOURCE);
  private readonly fonts = inject(TEXT_FONT_LOADER);

  readonly scope = signal(OcrScope.CurrentPage);
  readonly rangeText = signal('');
  readonly language = signal(OcrLanguage.Both);
  readonly skipTextPages = signal(true);
  /** Pages read although they already had text (an earlier reading, or real text). */
  readonly pagesWithText = signal<readonly number[]>([]);
  /** What Apply does with those pages: leave them as they are, or erase their text and write the new reading. */
  readonly existingText = signal(OcrExistingText.Keep);
  readonly digitStyle = signal(OcrDigitStyle.Keep);
  readonly stripTashkeel = signal(false);
  readonly stripKashida = signal(false);
  /** One reading per line instead of two for mixed lines: much quicker, a little less exact on Latin words inside Arabic. */
  readonly fastMode = signal(false);
  /** Even out uneven scan light and treat the page as a photograph before reading. */
  readonly enhanceScan = signal(true);
  /** Leave repeated headers, footers and page numbers out of the text layer after their first page. */
  readonly skipRunningLines = signal(false);
  /** The words come in as real, visible text the person can edit (the default), or only as an invisible searchable layer over the scan. */
  readonly editableText = signal(true);
  /** Also redraw the charts that are recognised as vector charts over the scanned ones. */
  readonly rebuildCharts = signal(false);
  readonly chartsFound = signal(0);
  /** Every table, chart and shape found, so each can be left out of the redraw. */
  readonly parts = signal<readonly OcrPdfPart[]>([]);
  private readonly leftOut = signal<ReadonlySet<string>>(new Set());
  private readonly analyzer = defaultLayoutAnalyzer();
  private current: OcrImage | null = null;
  private charts = new Map<number, { chart: OcrChart; pictureWidth: number }[]>();
  private shapes = new Map<number, { shape: OcrShape; pictureWidth: number }[]>();
  private tables = new Map<number, { table: OcrTable; cellText: ReadonlyMap<string, string>; pictureWidth: number }[]>();
  readonly status = signal(OcrPanelStatus.Setup);
  readonly progress = this.ocr.progress;
  readonly skippedPages = signal(0);
  readonly summary = signal<OcrWriteSummary | null>(null);
  readonly failed = signal(false);
  private readonly results = signal<OcrResultMap>(new Map());

  readonly pages = computed<number[] | null>(() => {
    const count = this.host.pagesCount();
    switch (this.scope()) {
      case OcrScope.CurrentPage:
        return count > 0 ? [Math.min(this.host.currentPage(), count - 1)] : [];
      case OcrScope.WholeDocument:
        return Array.from({ length: count }, (_, page) => page);
      case OcrScope.Range:
        return parsePageRange(this.rangeText(), count);
    }
  });
  readonly canStart = computed(
    () => this.status() === OcrPanelStatus.Setup && this.host.canEdit() && (this.pages()?.length ?? 0) > 0
  );
  readonly review = computed(() => reviewItems(this.results()));
  readonly pagesRead = computed(() => this.results().size);
  readonly percent = computed(() => {
    const { done, total, linesDone, linesTotal } = this.progress();
    if (total === 0) return 0;
    const part = linesTotal > 0 ? linesDone / linesTotal : 0;
    return Math.min(100, Math.round(((done + part) / total) * 100));
  });

  /** Bumped whenever the panel is reset, so a run that ends later does not write into the next one. */
  private run = 0;

  /** Set from the first click until the run ends, so a second click cannot start another read. */
  private starting = false;

  async start(): Promise<void> {
    if (this.starting) return;
    this.starting = true;
    try {
      await this.read();
    } finally {
      this.starting = false;
    }
  }

  private async read(): Promise<void> {
    const mine = ++this.run;
    const pages = this.pages();
    const bytes = await this.host.documentBytes();
    if (!pages?.length || !bytes) return;
    if (
      this.scope() === OcrScope.WholeDocument &&
      pages.length >= PDF_OCR_WHOLE_DOC_FAST_PAGES &&
      !this.fastMode()
    ) {
      this.fastMode.set(true);
    }
    this.status.set(OcrPanelStatus.Working);
    this.failed.set(false);
    this.skippedPages.set(0);
    this.pagesWithText.set([]);
    const collected = new Map<number, OcrPageResult>();
    this.charts = new Map();
    this.shapes = new Map();
    this.tables = new Map();
    this.chartsFound.set(0);
    this.parts.set([]);
    this.leftOut.set(new Set());
    const session = await this.source.open(bytes);
    try {
      const handle = this.ocr.start({
        pages,
        options: {
          language: this.language(),
          digits: this.digitStyle(),
          stripTashkeel: this.stripTashkeel(),
          stripKashida: this.stripKashida(),
          fast: this.fastMode(),
          photo: this.enhanceScan(),
        },
        render: page => this.render(page, session),
        onPage: (page, result) => {
          if (mine !== this.run) return;
          const charts = this.collectCharts(page, result);
          collected.set(page, charts.length ? inChartOrder(withoutGraphicMarks(result, charts), charts) : result);
        },
      });
      const summary = await handle.result;
      if (mine !== this.run) return;
      this.skippedPages.set(summary.skipped);
      this.results.set(collected);
      this.failed.set(summary.stage === OcrBatchStage.Failed);
      this.status.set(this.nextStatus([...collected.values()].filter(result => result.lines.length > 0).length, summary.stage));
    } finally {
      session.close();
    }
  }

  correct(id: string, text: string): void {
    const item = this.review().find(candidate => candidate.id === id);
    const result = item ? this.results().get(item.page) : undefined;
    if (!item || !result) return;
    const next = new Map(this.results());
    next.set(item.page, correctWord(result, item.line, item.word, text.trim() || item.text));
    this.results.set(next);
  }

  cancel(): void {
    this.ocr.cancel();
  }

  /** Chooses pages first to last (0-based, inclusive) so the panel opens ready to read them. */
  presetRange(first: number, last: number): void {
    this.scope.set(OcrScope.Range);
    this.rangeText.set(first === last ? `${first + 1}` : `${first + 1}-${last + 1}`);
    this.status.set(OcrPanelStatus.Setup);
  }

  /** Writes the text layer into the document. */
  async apply(): Promise<void> {
    if (this.status() !== OcrPanelStatus.Review || this.results().size === 0) return;
    this.status.set(OcrPanelStatus.Applying);
    const font = await this.fonts(TextFontFile.Sans);
    const replacing = this.existingText() === OcrExistingText.Replace;
    const hasText = new Set(this.pagesWithText());
    const dropped = (page: number): boolean => hasText.has(page) && !replacing;
    const read = [...this.results().entries()].filter(([page]) => !dropped(page)).sort(([a], [b]) => a - b);
    if (read.length === 0) {
      this.summary.set({ pages: 0, lines: 0, words: 0 });
      this.results.set(new Map());
      this.status.set(OcrPanelStatus.Done);
      return;
    }
    const erasures = replacing
      ? read.flatMap(([page]): PageOverlay[] => {
          const size = hasText.has(page) ? this.host.pageSize(page) : null;
          return size ? [{ page, cover: null, image: null, erase: { x: 0, y: 0, width: size.width, height: size.height } }] : [];
        })
      : [];
    const kept = this.skipRunningLines() ? withoutRunningLines(read.map(([, result]) => result)) : read.map(([, result]) => result);
    const items = read
      .map(([page], index): [number, OcrPageResult] => [page, kept[index]])
      .flatMap(([page, result]) => {
        const size = this.host.pageSize(page);
        const drawn = (this.tables.get(page) ?? []).filter((_, index) => this.isRedrawn(`${OcrRegionKind.Table}:${page}:${index}`)).map(entry => entry.table.box);
        return size ? ocrTextOverlays(page, withoutLinesIn(result, drawn), size, font, this.editableText()) : [];
      });
    const redrawn = <T>(page: number, kind: OcrRegionKind, list: readonly T[]): T[] => list.filter((_, index) => this.isRedrawn(`${kind}:${page}:${index}`));
    const chartItems = [...this.charts.entries()].filter(([page]) => !dropped(page)).flatMap(([page, all]) => {
      const list = redrawn(page, OcrRegionKind.Chart, all);
      const size = this.host.pageSize(page);
      return size ? list.map(entry => ocrChartOverlay(page, entry.chart, size, entry.pictureWidth, font)) : [];
    });
    const shapeItems = [...this.shapes.entries()].filter(([page]) => !dropped(page)).flatMap(([page, all]) => {
      const list = redrawn(page, OcrRegionKind.Shape, all);
      const size = this.host.pageSize(page);
      if (!size) return [];
      return list
        .map(entry => ocrShapeOverlay(page, entry.shape, size, entry.pictureWidth))
        .filter((item): item is PageOverlay => item !== null);
    });
    const tableItems = [...this.tables.entries()].filter(([page]) => !dropped(page)).flatMap(([page, all]) => {
      const list = redrawn(page, OcrRegionKind.Table, all);
      const size = this.host.pageSize(page);
      const rightToLeft = this.results().get(page)?.direction === OcrDirection.RightToLeft;
      return size
        ? list.flatMap(entry =>
            ocrTableOverlays(page, entry.table, entry.cellText, size, entry.pictureWidth, font, rightToLeft)
          )
        : [];
    });
    // Tables, shapes and charts go first so the invisible text stays on top of them.
    const all = [...erasures, ...tableItems, ...shapeItems, ...chartItems, ...items];
    if (all.length === 0) {
      this.summary.set(null);
      this.results.set(new Map());
      this.status.set(OcrPanelStatus.Done);
      return;
    }
    const done = await this.port.applyEdit({ kind: 'overlay', items: all });
    if (!done) {
      this.failed.set(true);
      this.status.set(OcrPanelStatus.Failed);
      return;
    }
    this.summary.set({
      pages: read.length,
      lines: items.filter(item => item.text).length,
      words: items.reduce((sum, item) => sum + (item.text?.text.split(' ').length ?? 0), 0),
    });
    this.results.set(new Map());
    this.status.set(OcrPanelStatus.Done);
  }

  isRedrawn(key: string): boolean {
    return !this.leftOut().has(key);
  }

  /** Includes or leaves out one found part when the page is redrawn. */
  togglePart(key: string): void {
    this.leftOut.update(set => {
      const next = new Set(set);
      if (!next.delete(key)) next.add(key);
      return next;
    });
  }

  close(): void {
    this.ocr.cancel();
    this.ocr.release();
    this.reset();
    this.panels.close();
  }

  /**
   * Back to the options screen: no result, review, summary or error is kept, and a run still
   * finishing is ignored. The choices (language, digits, switches, pages) stay as they were.
   */
  reset(): void {
    this.run++;
    this.status.set(OcrPanelStatus.Setup);
    this.results.set(new Map());
    this.parts.set([]);
    this.leftOut.set(new Set());
    this.summary.set(null);
    this.failed.set(false);
    this.skippedPages.set(0);
    this.pagesWithText.set([]);
    this.existingText.set(OcrExistingText.Keep);
    this.chartsFound.set(0);
    this.charts = new Map();
    this.shapes = new Map();
    this.tables = new Map();
    this.current = null;
  }

  private nextStatus(read: number, stage: OcrBatchStage): OcrPanelStatus {
    if (stage === OcrBatchStage.Failed && read === 0) return OcrPanelStatus.Failed;
    return read > 0 ? OcrPanelStatus.Review : OcrPanelStatus.Done;
  }

  private async render(page: number, session: OcrPageSession): Promise<OcrImage | null> {
    if (await this.hasRealText(page)) {
      if (this.skipTextPages()) return null;
      this.pagesWithText.update(list => [...list, page]);
    }
    this.current = await session.render(page);
    return this.current;
  }

  /** Finds the charts, shapes and tables to redraw on a page; returns the boxes of the charts, where the drawing's marks are not text. */
  private collectCharts(page: number, result: OcrPageResult): OcrGraphicArea[] {
    const image = this.current;
    if (!this.rebuildCharts() || !image) return [];
    const regions = this.analyzer.analyze(image, result).regions;
    const found = regions
      .filter(region => region.kind === OcrRegionKind.Chart && region.chart)
      .map(region => ({ chart: region.chart as OcrChart, pictureWidth: image.width }));
    const shapes = regions
      .filter(region => region.kind === OcrRegionKind.Shape && region.shape)
      .map(region => ({ shape: region.shape as OcrShape, pictureWidth: image.width }));
    const tables = regions
      .filter(region => region.kind === OcrRegionKind.Table && region.table)
      .map(region => ({
        table: region.table as OcrTable,
        cellText: region.cellText ?? new Map<string, string>(),
        pictureWidth: image.width,
      }));
    if (found.length) this.charts.set(page, found);
    if (tables.length) this.tables.set(page, tables);
    if (shapes.length) this.shapes.set(page, shapes);
    this.chartsFound.update(count => count + found.length + shapes.length + tables.length);
    const part = (kind: OcrRegionKind, index: number, label: string): OcrPdfPart => ({ key: `${kind}:${page}:${index}`, kind, page, label });
    const listed = regions.filter(region => region.kind === OcrRegionKind.Chart && region.chart).map((region, index) => part(OcrRegionKind.Chart, index, regionSummary(region)));
    const listedShapes = regions.filter(region => region.kind === OcrRegionKind.Shape && region.shape).map((_, index) => part(OcrRegionKind.Shape, index, ''));
    const listedTables = regions.filter(region => region.kind === OcrRegionKind.Table && region.table).map((region, index) => part(OcrRegionKind.Table, index, regionSummary(region)));
    this.parts.update(all => [...all, ...listedTables, ...listedShapes, ...listed]);
    return found.map(entry => ({ box: entry.chart.box, wedges: entry.chart.type === OcrChartType.Pie || entry.chart.type === OcrChartType.Donut }));
  }

  private async hasRealText(page: number): Promise<boolean> {
    const runs = await this.host.fallbackPageText(page);
    let letters = 0;
    for (const run of runs) {
      letters += run.text.replace(/\s/g, '').length;
      if (letters >= REAL_TEXT_CHARACTERS) return true;
    }
    return false;
  }
}
