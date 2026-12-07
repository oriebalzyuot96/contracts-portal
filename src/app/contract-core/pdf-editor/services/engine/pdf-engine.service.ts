import { credentialsFor } from 'src/app/shared/security/resource-url';
import { pdfShellElementId } from '../../shared/helper/pdf-shell-element-id';
import { Injectable, signal } from '@angular/core';
import { Subject } from 'rxjs';
import { visibleCentreOf } from '../../pdf-field-anchor';
import { type PagePoint } from '../../models/field-anchor-page-point.model';
import type { PDFDocumentLoadingTask, PDFDocumentProxy, PDFPageProxy } from 'pdfjs-dist';
import type { PdfTextItem } from '../../models/detect-pdf-text-item.model';
import type { PDFFindController, PDFLinkService, PDFViewer } from 'pdfjs-dist/web/pdf_viewer.mjs';
import { EMPTY_FIND } from '../../constants/find.constants';
import { PdfFindOptions } from '../../models/find-pdf-find-options.model';
import { PdfFindState } from '../../enums/find-pdf-find-state.enum';
import { PdfFindStatus } from '../../models/find-pdf-find-status.model';
import { PdfPageMatches } from '../../models/find-pdf-page-matches.model';
import { environment } from '../../../../../environments/environment';
import { buildPdfjsGetDocumentBase, PDFJS_IMAGES_PATH } from 'src/app/core/helpers/pdfjs-document-params';
import { loadPdfjs, loadPdfjsViewer } from 'src/app/core/helpers/pdfjs-loader';
import { resolveBrowserAssetUrl } from '../../../../shared/utils/resolve-browser-asset-url';
import type { PdfRect } from '../../models/geometry-pdf-rect.model';
import type { PdfSize } from '../../models/geometry-pdf-size.model';
import { runWidth } from '../../pdf-text-edit';
import { revealCentre, revealScroll } from '../../pdf-reveal';
import { isAppleMobile } from 'src/app/shared/utils/is-apple-mobile';
import {
  APPLE_MOBILE_KEEP_RADIUS,
  BLANK_PAGE_RETRY_PIXEL_SHARE,
  appleMobilePagePixels,
  canvasMegabytes,
  farPages,
} from '../../pdf-canvas-budget';
import {
  RENDERING_FINISHED,
  RENDERING_INITIAL,
  RENDERING_PAUSED,
  RENDERING_RUNNING,
  type PageCanvasState,
  pageCanvasProblem,
  watchdogAction,
  watchdogAlerts,
} from '../../pdf-page-watchdog';
import { PdfPageCanvasProblem } from '../../enums/page-canvas-problem.enum';
import { PdfWatchdogAction } from '../../enums/page-watchdog-action.enum';
import { PdfTraceKind } from '../../enums/viewer-trace-kind.enum';
import type { PdfTraceSink } from '../../models/viewer-trace.model';
import { traceErrorText } from '../../pdf-viewer-trace';
import { type PageTextItem } from '../../models/text-edit-page-text-item.model';
import type { IntakeResult } from '../../types/safety-shared-document-intake.types';
import { openThroughIntake } from '../../features/safety-shared/viewer-intake';
import { FastTextAccessibilityManager } from './fast-text-accessibility-manager';
import { PdfPagePreviews } from './pdf-page-previews';
import type { PdfViewerPlatform } from '../../enums/viewer-platform.enum';
import {
  DRAWN_AHEAD_ATTRIBUTE,
  MAX_KEPT_PAGES,
  SCROLL_AHEAD_TUNING,
  SCROLL_SETTLE_MS,
  TEXT_ALL_ATTRIBUTE,
  TEXT_NEAR_ATTRIBUTE,
  TEXT_NEAR_DELAY_MS,
  textNearPages,
  type PageRange,
  type ScrollAheadTuning,
  drawAheadPages,
  drawAheadReach,
  drawnPagesBudgetBytes,
  fitsDrawnBudget,
  isFastScroll,
  pagesOverCap,
  previewPlan,
  scrollSpeed,
  viewerPlatform,
} from '../../pdf-scroll-ahead';
import {
  PDF_HUGE_CANVAS_PAGE_THRESHOLD,
  PDF_HUGE_CANVAS_PIXEL_SCALE,
} from '../../../shared/doc-scale.constants';

/** Zoom 100 % is 1 CSS px per PDF point; PDFViewer's scale 1 is 96/72 px per point. */
const VIEWER_SCALE_PER_ZOOM = 72 / 96;
const CONTAINER_PADDING = 50;
/** Viewers this narrow (phones, down to 300px) keep a thin margin so the page gets the width. */
const NARROW_VIEWER_WIDTH = 480;
const NARROW_CONTAINER_PADDING = 16;
const AUTOMATIC_ZOOM_EPSILON_PCT = 1;
const MIN_ZOOM_PERCENT = 25;
const MAX_ZOOM_PERCENT = 500;
const ZOOM_STEP = 10;
const PAGE_SIZE_BATCH = 25;
/** Page views tuned per turn so a long file does not block the first paint. */
const PAGE_VIEW_TUNE_CHUNK = 40;
/** Longer documents do not have every page's size read after opening: only the pages a field is put on. */
const PAGE_SIZE_PRELOAD_LIMIT = 300;
const STYLESHEET_ATTRIBUTE = 'data-pdfjs-viewer-css';
/** A page in view is given this long to finish drawing before the watchdog looks at its canvas. */
const WATCHDOG_WAIT_MS = 1500;
/** How many more times the watchdog looks at a page that is still drawing or waiting its turn. */
const WATCHDOG_MAX_WAITS = 8;
/** Past the end of a scroll by this much, the pages ahead that were held back are drawn. */
const DRAW_AHEAD_RESUME_MS = SCROLL_SETTLE_MS + 20;
const BYTES_PER_PIXEL = 4;

/** The parts of a pdf.js page view the engine reads and drives. */
interface PageViewHandle {
  id: number;
  renderingState?: number;
  canvas?: HTMLCanvasElement | null;
  maxCanvasPixels?: number;
  viewport?: { scale?: number };
  div?: HTMLElement;
  /** The sharper canvas pdf.js lays over the part in view of a page too large for one canvas. */
  detailView?: object | null;
  reset(): void;
  destroy(): void;
}

/** The pages in view as pdf.js hands them to its rendering queue. */
interface VisiblePagesHandle {
  first?: { id: number };
  last?: { id: number };
}

/** The parts of pdf.js's rendering queue the engine drives. */
interface RenderingQueueHandle {
  getHighestPriority(
    visible: VisiblePagesHandle,
    views: PageViewHandle[],
    scrolledDown: boolean,
    ...rest: unknown[]
  ): PageViewHandle | null;
  renderHighestPriority(): void;
}

const canvasBytes = (canvas: HTMLCanvasElement | null | undefined): number =>
  canvas ? canvas.width * canvas.height * BYTES_PER_PIXEL : 0;

export { pdfShellElementId };

const isTouchDevice = (): boolean => isAppleMobile() || /Android/.test(navigator.userAgent);

function baseCanvasPixelBudget(): number {
  const { iosMaxPixels, androidMaxPixels, desktopMaxPixels } = environment.pdfEditor.viewerCanvas;
  if (isAppleMobile()) return iosMaxPixels;
  return isTouchDevice() ? androidMaxPixels : desktopMaxPixels;
}

function maxCanvasPixelsForPageCount(pageCount: number): number {
  let budget = baseCanvasPixelBudget();
  if (isAppleMobile()) {
    budget = appleMobilePagePixels({
      basePixels: budget,
      pageCount,
      devicePixelRatio: window.devicePixelRatio,
    });
  }
  if (pageCount > PDF_HUGE_CANVAS_PAGE_THRESHOLD) {
    budget = Math.floor(budget * PDF_HUGE_CANVAS_PIXEL_SCALE);
  }
  return budget;
}

let stylesheet: Promise<void> | undefined;

function loadStylesheet(): Promise<void> {
  stylesheet ??= new Promise<void>(resolve => {
    if (document.querySelector(`link[${STYLESHEET_ATTRIBUTE}]`)) {
      resolve();
      return;
    }
    const link = document.createElement('link');
    link.rel = 'stylesheet';
    link.href = resolveBrowserAssetUrl('assets/pdfjs/pdf_viewer.css');
    link.setAttribute(STYLESHEET_ATTRIBUTE, '');
    link.onload = () => resolve();
    link.onerror = () => resolve();
    document.head.appendChild(link);
  });
  return stylesheet;
}

function base64ToBytes(value: string): Uint8Array {
  const raw = value.includes(',') ? value.slice(value.indexOf(',') + 1) : value;
  const binary = atob(/\s/.test(raw) ? raw.replace(/\s/g, '') : raw);
  const bytes = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
  return bytes;
}

const isUrl = (value: string): boolean => /^(https?:|\/)/.test(value);

/** The raw bytes behind a source string, read again for the intake after the viewer refused them. */
async function sourceBytes(source: string): Promise<Uint8Array> {
  if (source.startsWith('blob:') || isUrl(source)) {
    const response = await fetch(source, { credentials: credentialsFor(source) });
    return new Uint8Array(await response.arrayBuffer());
  }
  return base64ToBytes(source);
}

/**
 * Wraps pdf.js's `PDFViewer`, one per editor. The viewer owns scrolling, page virtualisation
 * and redraws; this class adds the editor's zoom rules and 0-based page numbering.
 */
@Injectable()
export class PdfEngine {
  readonly pagesCount = signal(0);
  /** Goes up whenever another document (or a rewritten copy of this one) is put on screen. */
  readonly documentRevision = signal(0);
  /** The shown document's own page labels (such as roman numerals), one per page; null without any. */
  readonly pageLabels = signal<readonly string[] | null>(null);
  readonly currentPage = signal(0);
  /** The 0-based index of each page whose text layer pdf.js has just laid out. */
  readonly textLayerRendered = new Subject<number>();
  /** The 0-based index of each page whose canvas pdf.js has finished painting. */
  readonly pageRendered = new Subject<number>();
  /** Inspects opened files and unlocks or repairs the ones the viewer refuses; set by the editor. */
  intake: { open(bytes: Uint8Array): Promise<IntakeResult> } | null = null;
  /** Receives what the viewer does, for the signing page's diagnostics; set by the editor. */
  trace: PdfTraceSink | null = null;
  readonly zoomPercent = signal<number | null>(null);
  readonly isAutomaticZoom = signal(true);
  /** The automatic zoom: the page as wide as the viewer, or the whole page in view. */
  readonly fitMode = signal<'width' | 'page'>('width');

  /** Called once a document's pages exist. */
  onPagesInit: () => void = () => {};
  /** pdf.js empties a page element when it resets the page, so layers are put back here. */
  onPageRender: (pageIndex: number) => void = () => {};
  onViewChange: () => void = () => {};

  /** The text search: query, current hit, total and pdf.js's state. */
  readonly find = signal<PdfFindStatus>(EMPTY_FIND);
  readonly findOptions = signal<PdfFindOptions>({
    caseSensitive: false,
    entireWord: false,
    matchDiacritics: false,
  });
  /** Pages with hits for the current search, in page order. */
  readonly pageMatches = signal<readonly PdfPageMatches[]>([]);
  /** Share of pages searched so far (0..1) while a search runs. */
  readonly findProgress = signal(0);

  private viewer: PDFViewer | null = null;
  private findController: PDFFindController | null = null;
  private eventBus: { dispatch(name: string, data: object): void } | null = null;
  private linkService: PDFLinkService | null = null;
  private container: HTMLElement | null = null;
  private shown: PDFDocumentProxy | null = null;
  private firstPageSize: PdfSize | null = null;
  /** Real size of each page of the shown document, in PDF points; the viewer lays out every page it has not loaded yet like page 1. */
  private readonly pageSizes = new Map<number, PdfSize>();
  private readonly tasks = new Set<PDFDocumentLoadingTask>();
  private destroyed = false;
  private attached!: () => void;
  private readonly whenAttached = new Promise<void>(resolve => (this.attached = resolve));
  private isSmallScreen = false;
  private watchdogTimer: ReturnType<typeof setTimeout> | null = null;
  private watchdogWaits = 0;
  private containerHadSize = true;
  /** Pages the watchdog has drawn again for the shown document; each is redrawn once only. */
  private readonly redrawnPages = new Set<number>();
  private readonly failedPages = new Set<number>();
  private scrollTuning: ScrollAheadTuning = { ...SCROLL_AHEAD_TUNING };
  private renderingQueue: RenderingQueueHandle | null = null;
  /**
   * Finished pages (0-based) pdf.js dropped from its cache of ten and the engine keeps drawn.
   * pdf.js no longer knows them, so the engine alone frees them. Always empty on Apple mobile.
   */
  private readonly keptViews = new Map<number, PageViewHandle>();
  /** pdf.js's own `destroy` of each page view whose `destroy` the engine answers. */
  private readonly releases = new WeakMap<PageViewHandle, () => void>();
  private scrollTop = 0;
  private scrollAt = 0;
  private scrollPixelsPerSecond = 0;
  private isScrollForward = true;
  private drawAheadTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly onScroll = (): void => {
    const container = this.container;
    if (!container) return;
    const now = performance.now();
    const delta = container.scrollTop - this.scrollTop;
    if (delta) this.isScrollForward = delta > 0;
    this.scrollPixelsPerSecond = scrollSpeed(delta, now - this.scrollAt);
    this.scrollTop = container.scrollTop;
    this.scrollAt = now;
  };
  private readonly previews = new PdfPagePreviews({
    pageElement: page => this.pageElement(page),
    visibleRange: () => this.visibleRange(),
    isForward: () => this.isScrollForward,
    renderingState: page => this.pageView(page)?.renderingState,
    renderFailed: page => this.failedPages.has(page),
    drawnCanvas: page => {
      const view = this.pageView(page);
      return view?.renderingState === RENDERING_FINISHED ? (view.canvas ?? null) : null;
    },
    isViewerPage: page => this.isViewerPage(page),
    isBusy: () => this.isScrollingFast() || this.isDrawingVisiblePage(),
    stored: (page, bytes, totalBytes, fromViewer) => {
      if (!this.trace?.enabled) return;
      this.trace.record(PdfTraceKind.Preview, { page: page + 1, bytes, totalBytes, fromViewer });
    },
  });

  /** Switches the scroll speed-ups; a screen or a test may narrow them. */
  useScrollTuning(tuning: Partial<ScrollAheadTuning>): void {
    this.scrollTuning = { ...this.scrollTuning, ...tuning };
  }

  setSmallScreen(value: boolean): void {
    this.isSmallScreen = value;
  }

  async attach(
    container: HTMLElement,
    viewerElement: HTMLElement,
    instanceId: string
  ): Promise<void> {
    this.destroyed = false;
    const [module, pdfjsLib] = await Promise.all([
      loadPdfjsViewer(),
      loadPdfjs(),
      loadStylesheet(),
    ]);
    if (this.destroyed) return;
    this.container = container;
    const eventBus = new module.EventBus();
    // Links in the PDF become clickable with the annotation layer; keep the signing page open.
    const linkService = new module.PDFLinkService({
      eventBus,
      externalLinkTarget: module.LinkTarget.BLANK,
      externalLinkRel: 'noopener noreferrer nofollow',
    });
    // Search runs on the page text; pdf.js marks the hits in the text layer.
    const findController = new module.PDFFindController({ eventBus, linkService });
    viewerElement.classList.add('pdfViewer');
    // pdf.js rejects a visible container that is not absolutely positioned; ours is relative in the page layout.
    const previousPosition = container.style.getPropertyValue('position');
    const previousPriority = container.style.getPropertyPriority('position');
    container.style.setProperty('position', 'absolute', 'important');
    let viewer: InstanceType<typeof module.PDFViewer>;
    try {
      viewer = new module.PDFViewer({
        container: container as HTMLDivElement,
        viewer: viewerElement as HTMLDivElement,
        eventBus,
        linkService,
        findController,
        maxCanvasPixels: maxCanvasPixelsForPageCount(0),
        // pdf.js shows a page that takes longer than this to draw on a second canvas it copies
        // into, so the page holds two full canvases while it draws. WebKit on iOS caps the memory
        // of all canvases, and a slow phone passes the limit on every dense page; there the
        // canvas is shown and drawn in place.
        ...(isAppleMobile() ? { minDurationToUpdateCanvas: 0 } : {}),
        // A detail canvas is a second full-budget canvas per zoomed page, which WebKit's total
        // canvas memory on iOS has no room for.
        enableDetailCanvas: isTouchDevice()
          ? !isAppleMobile() && environment.pdfEditor.viewerCanvas.androidDetailCanvas
          : true,
        // The text layer only carries search highlights; it takes no pointer events (see the styles).
        textLayerMode: 1,
        // Earlier signers' filled fields live in widget appearance streams. ENABLE paints them;
        // read-only text fields land on their own canvases in the annotation layer.
        annotationMode: pdfjsLib.AnnotationMode.ENABLE,
        annotationEditorMode: pdfjsLib.AnnotationEditorType.DISABLE,
        removePageBorders: true,
        imageResourcesPath: PDFJS_IMAGES_PATH,
      });
    } finally {
      if (previousPosition)
        container.style.setProperty('position', previousPosition, previousPriority);
      else container.style.removeProperty('position');
    }
    linkService.setViewer(viewer);
    this.viewer = viewer;
    this.drawAheadThrough(viewer);
    container.addEventListener('scroll', this.onScroll, { passive: true });
    this.linkService = linkService;
    this.findController = findController;
    this.eventBus = eventBus;
    eventBus.on(
      'updatefindmatchescount',
      ({ matchesCount }: { matchesCount: { current: number; total: number } }) => {
        this.find.update(f => ({ ...f, current: matchesCount.current, total: matchesCount.total }));
        this.collectPageMatches();
      }
    );
    eventBus.on(
      'updatefindcontrolstate',
      ({
        state,
        matchesCount,
      }: {
        state: number;
        matchesCount: { current: number; total: number };
      }) => {
        const states = [
          PdfFindState.Found,
          PdfFindState.NotFound,
          PdfFindState.Wrapped,
          PdfFindState.Pending,
        ];
        this.find.update(f => ({
          ...f,
          state: states[state] ?? PdfFindState.Idle,
          current: matchesCount.current,
          total: matchesCount.total,
        }));
        this.collectPageMatches();
      }
    );

    eventBus.on('pagesinit', () => {
      const canvasBudget = maxCanvasPixelsForPageCount(viewer.pagesCount);
      this.pagesCount.set(viewer.pagesCount);
      if (viewer.maxCanvasPixels !== canvasBudget) {
        viewer.maxCanvasPixels = canvasBudget;
      }
      this.redrawnPages.clear();
      this.textNear.clear();
      this.failedPages.clear();
      this.trace?.record(PdfTraceKind.Document, {
        pages: viewer.pagesCount,
        pagePixels: canvasBudget,
      });
      // Wrap destroy before pdf.js draws, then let the first page through. Walking every
      // page view here held the prepare dialog until a 500-page template finished.
      this.keepDrawnPages(viewer);
      this.onPagesInit();
      this.tunePageViews(viewer, instanceId, canvasBudget);
    });
    eventBus.on('pagechanging', ({ pageNumber }: { pageNumber: number }) =>
      this.currentPage.set(pageNumber - 1)
    );
    const reattach = ({ pageNumber }: { pageNumber: number }): void =>
      this.onPageRender(pageNumber - 1);
    eventBus.on('pagerender', (event: { pageNumber: number }) => {
      reattach(event);
      // pdf.js holds the page in its own cache again from here.
      this.keptViews.delete(event.pageNumber - 1);
      this.previews.renderStarted(event.pageNumber - 1);
      if (this.trace?.enabled) {
        this.trace.record(PdfTraceKind.RenderStarted, { page: event.pageNumber });
      }
    });
    eventBus.on(
      'pagerendered',
      (event: {
        pageNumber: number;
        error?: unknown;
        cssTransform?: boolean;
        isDetailView?: boolean;
      }) => {
        reattach(event);
        this.noteRendered(event.pageNumber - 1, event.error);
        if (!event.cssTransform && !event.isDetailView) {
          this.previews.rendered(event.pageNumber - 1);
        }
        this.pageRendered.next(event.pageNumber - 1);
      }
    );
    eventBus.on('updateviewarea', () => {
      if (isAppleMobile()) this.releaseFarPages(APPLE_MOBILE_KEEP_RADIUS);
      this.markTextNear();
      this.previews.viewMoved();
      this.onViewChange();
    });
    eventBus.on('textlayerrendered', ({ pageNumber }: { pageNumber: number }) =>
      this.textLayerRendered.next(pageNumber - 1)
    );
    this.attached();
  }

  /** Accepts a blob, data or http URL, or a base64 string, as the upload screens hand over. */
  shownPdfBytes(): Promise<Uint8Array> | null {
    return this.shown?.getData() ?? null;
  }

  async loadDocument(source: string): Promise<PDFDocumentProxy> {
    const pdfjsLib = await loadPdfjs();
    const base = buildPdfjsGetDocumentBase(this.isSmallScreen);
    const trimmed = source.trim();
    let task: PDFDocumentLoadingTask;
    if (trimmed.startsWith('data:')) {
      // The production Content-Security-Policy blocks fetch() of data: URLs.
      const payload = trimmed.slice(trimmed.indexOf(',') + 1);
      task = pdfjsLib.getDocument({ ...base, data: base64ToBytes(payload) });
    } else if (trimmed.startsWith('blob:')) {
      const buffer = await (await fetch(trimmed)).arrayBuffer();
      task = pdfjsLib.getDocument({ ...base, data: new Uint8Array(buffer) });
    } else if (isUrl(trimmed)) {
      task = pdfjsLib.getDocument({ ...base, url: trimmed });
    } else {
      task = pdfjsLib.getDocument({ ...base, data: base64ToBytes(trimmed) });
    }
    if (this.destroyed) {
      // The editor closed while the file was being read; the worker must not outlive it.
      await task.destroy();
      throw new Error('PDF engine destroyed while loading');
    }
    const start = (bytes?: Uint8Array): Promise<PDFDocumentProxy> => {
      const loading = bytes ? pdfjsLib.getDocument({ ...base, data: bytes }) : task;
      this.tasks.add(loading);
      return loading.promise;
    };
    if (!this.intake) return start();
    return openThroughIntake({
      open: start,
      intake: this.intake,
      openedBytes: document => document.getData(),
      sourceBytes: () => sourceBytes(trimmed),
    });
  }

  isShowing(document: PDFDocumentProxy): boolean {
    return this.shown === document;
  }

  /** Frees a document loaded here that nothing shows any more. */
  release(document: PDFDocumentProxy): void {
    if (this.shown === document) return;
    const task = document.loadingTask;
    this.tasks.delete(task);
    void task.destroy();
  }

  /** False when this document is already showing, so no `onPagesInit` will follow. */
  async show(document: PDFDocumentProxy): Promise<boolean> {
    await this.whenAttached;
    if (this.shown === document) return false;
    this.shown = document;
    this.documentRevision.update(revision => revision + 1);
    this.pageLabels.set(null);
    void Promise.resolve()
      .then(() => document.getPageLabels())
      .then(labels => {
        if (this.shown === document) this.pageLabels.set(labels?.length ? labels : null);
      })
      .catch(() => undefined);
    const page = await document.getPage(1);
    const viewport = page.getViewport({ scale: 1 });
    this.firstPageSize = { width: viewport.width, height: viewport.height };
    this.pageSizes.clear();
    this.pageSizes.set(0, this.firstPageSize);
    void this.preloadPageSizes(document);
    this.currentPage.set(0);
    if (this.isAutomaticZoom()) this.computeAutomaticZoom();
    this.clearSearch();
    this.releaseKeptPages();
    this.previews.start(null, null);
    this.viewer!.setDocument(document);
    this.linkService!.setDocument(document);
    return true;
  }

  /** Searches the shown document; `again` steps to the next (or, with `previous`, the previous) hit. */
  search(query: string, options: { again?: boolean; previous?: boolean } = {}): void {
    if (!this.eventBus) return;
    const opts = this.findOptions();
    if (!options.again) {
      this.pageMatches.set([]);
      this.findProgress.set(0);
    }
    this.showAllText(!!query);
    this.find.update(f => ({ ...f, query, state: options.again ? f.state : PdfFindState.Pending }));
    this.eventBus.dispatch('find', {
      source: this,
      type: options.again ? 'again' : '',
      query,
      caseSensitive: opts.caseSensitive,
      entireWord: opts.entireWord,
      highlightAll: true,
      findPrevious: options.previous ?? false,
      matchDiacritics: opts.matchDiacritics,
    });
  }

  clearSearch(): void {
    this.showAllText(false);
    this.eventBus?.dispatch('findbarclose', { source: this });
    this.find.set(EMPTY_FIND);
    this.pageMatches.set([]);
    this.findProgress.set(0);
  }

  /** Reads the per-page hits pdf.js has found so far. */
  private collectPageMatches(): void {
    const matches =
      (this.findController as unknown as { pageMatches?: (number[] | undefined)[] } | null)
        ?.pageMatches ?? [];
    const pages: PdfPageMatches[] = [];
    let searched = 0;
    matches.forEach((hits, index) => {
      if (!hits) return;
      searched++;
      if (hits.length) pages.push({ page: index, count: hits.length });
    });
    this.pageMatches.set(pages);
    const total = this.viewer?.pagesCount ?? 0;
    this.findProgress.set(total ? searched / total : 0);
  }

  /** Page size in PDF points at scale 1. */
  pageSize(pageIndex: number): PdfSize | null {
    const view = this.viewer?.getPageView(pageIndex);
    const zoom = (this.zoomPercent() ?? 100) / 100;
    if (view?.pdfPage && view.viewport && this.viewer!.pagesCount) {
      return { width: view.viewport.width / zoom, height: view.viewport.height / zoom };
    }
    return this.pageSizes.get(pageIndex) ?? this.firstPageSize;
  }

  /** Whether `pageSize` is exact for all of these pages: drawn by the viewer, or read from the document. */
  hasPageSizes(pageIndexes: readonly number[]): boolean {
    return pageIndexes.every(
      index => this.pageSizes.has(index) || !!this.viewer?.getPageView(index)?.pdfPage
    );
  }

  /** Resolves once the real sizes of these pages are known, so `pageSize` is exact for them. */
  async ensurePageSizes(pageIndexes: readonly number[]): Promise<void> {
    const document = this.shown;
    if (!document) return;
    const wanted = [...new Set(pageIndexes)].filter(
      index => index >= 0 && index < document.numPages && !this.pageSizes.has(index)
    );
    // A few pages at a time, so a range over thousands of pages never opens them all at once.
    for (let start = 0; start < wanted.length; start += PAGE_SIZE_BATCH) {
      if (this.shown !== document) return;
      await Promise.all(
        wanted.slice(start, start + PAGE_SIZE_BATCH).map(async index => {
          const page = await document.getPage(index + 1);
          if (this.shown !== document) return;
          const { width, height } = page.getViewport({ scale: 1 });
          this.pageSizes.set(index, { width, height });
        })
      );
    }
  }

  /** Reads the sizes of a document's pages in the background; a very long one is read when a field needs it. */
  private async preloadPageSizes(document: PDFDocumentProxy): Promise<void> {
    if (document.numPages > PAGE_SIZE_PRELOAD_LIMIT) return;
    try {
      await this.ensurePageSizes(Array.from({ length: document.numPages - 1 }, (_, i) => i + 1));
    } catch {
      // The viewer's own sizes are used for a page that cannot be read.
    }
  }

  /** The viewer's finished drawing of a page of `document` with the page size, or null. */
  renderedPage(
    document: PDFDocumentProxy,
    pageIndex: number
  ): { canvas: HTMLCanvasElement; width: number; height: number } | null {
    if (this.shown !== document) return null;
    const view = this.viewer?.getPageView(pageIndex) as
      | { renderingState?: number; canvas?: HTMLCanvasElement | null }
      | undefined;
    const canvas = view?.canvas;
    const size = this.pageSize(pageIndex);
    if (view?.renderingState !== RENDERING_FINISHED || !canvas?.width || !canvas.height || !size) {
      return null;
    }
    return { canvas, width: size.width, height: size.height };
  }

  pageElement(pageIndex: number): HTMLElement | null {
    return this.viewer?.getPageView(pageIndex)?.div ?? null;
  }

  /** The text items of a page as pdf.js reads them; empty when no document is shown. */
  async pageText(pageIndex: number): Promise<PdfTextItem[]> {
    const document = this.shown;
    if (!document || pageIndex < 0 || pageIndex >= document.numPages) return [];
    const page = await document.getPage(pageIndex + 1);
    const content = await page.getTextContent();
    return (content.items as PdfTextItem[]).filter(item => typeof item.str === 'string');
  }

  /**
   * The text runs of a page with their boxes in shown-page points (top-left origin), font size,
   * font kind and direction. Runs that are not horizontal on the shown page are left out.
   */
  async pageTextRuns(pageIndex: number): Promise<PageTextItem[]> {
    const document = this.shown;
    if (!document || pageIndex < 0 || pageIndex >= document.numPages) return [];
    return textRunsOf(await document.getPage(pageIndex + 1), false);
  }

  /** The runs of one page of the shown PDF set in a bold font. */
  async pageBoldRuns(pageIndex: number): Promise<PageTextItem[]> {
    const document = this.shown;
    if (!document || pageIndex < 0 || pageIndex >= document.numPages) return [];
    const page = await document.getPage(pageIndex + 1);
    // Fonts reach the main thread while the page's drawing operations are built.
    await page.getOperatorList().catch(() => null);
    return (await textRunsOf(page, true)).filter(run => run.bold);
  }

  /**
   * The runs set in a bold font, per page of the shown PDF. pdf.js only hands over a font's name
   * and weight when a document is opened with `fontExtraProperties`, which costs memory, so a
   * separate copy is opened for this and closed again.
   */
  async boldTextRuns(): Promise<PageTextItem[][]> {
    const bytes = await this.shownPdfBytes();
    if (!bytes) return [];
    const pdfjsLib = await loadPdfjs();
    const task = pdfjsLib.getDocument({
      ...buildPdfjsGetDocumentBase(this.isSmallScreen),
      data: bytes.slice(),
      fontExtraProperties: true,
    });
    try {
      const document = await task.promise;
      const pages: PageTextItem[][] = [];
      for (let index = 0; index < document.numPages; index++) {
        const page = await document.getPage(index + 1);
        // Fonts reach the main thread while the page's drawing operations are built.
        await page.getOperatorList().catch(() => null);
        pages.push((await textRunsOf(page, true)).filter(run => run.bold));
        page.cleanup();
      }
      return pages;
    } catch {
      return [];
    } finally {
      await task.destroy();
    }
  }

  /** The document on screen; a new one means anything read from the old one is stale. */
  shownDocument(): PDFDocumentProxy | null {
    return this.shown;
  }

  /** The drawn canvas of a page, when the viewer has drawn it. */
  pageCanvas(pageIndex: number): HTMLCanvasElement | null {
    const view = this.viewer?.getPageView(pageIndex) as
      | { canvas?: HTMLCanvasElement | null }
      | undefined;
    return view?.canvas ?? this.pageElement(pageIndex)?.querySelector('canvas') ?? null;
  }

  scrollBox(): DOMRect | null {
    return this.container?.getBoundingClientRect() ?? null;
  }

  scrollByPixels(dy: number): void {
    this.container?.scrollBy({ top: dy });
  }

  /**
   * Screen boxes of the pages, for finding the page under the pointer. With `near`, only pages
   * within `span` of those pages are measured: reading every page's box on each pointer move
   * forces a layout per page, which freezes long documents.
   */
  pageBoxes(
    near?: readonly number[],
    span = 4
  ): { page: number; left: number; top: number; width: number; height: number }[] {
    const boxes = [];
    for (const page of pagesToMeasure(this.pagesCount(), near, span)) {
      const element = this.pageElement(page);
      if (!element) continue;
      const rect = element.getBoundingClientRect();
      boxes.push({ page, left: rect.left, top: rect.top, width: rect.width, height: rect.height });
    }
    return boxes;
  }

  /** The centre of the part of a page in view, in PDF points; null when the page is out of view. */
  visibleCentre(pageIndex: number): PagePoint | null {
    const pageDiv = this.pageElement(pageIndex);
    const size = this.pageSize(pageIndex);
    if (!this.container || !pageDiv || !size) return null;
    return visibleCentreOf(
      this.container.getBoundingClientRect(),
      pageDiv.getBoundingClientRect(),
      size.width
    );
  }

  visiblePages(): number[] {
    const visible = (
      this.viewer as unknown as { _getVisiblePages?: () => { views: { id: number }[] } } | null
    )?._getVisiblePages?.();
    return visible?.views.map(view => view.id - 1) ?? [];
  }

  goToPage(pageIndex: number): void {
    if (!this.viewer?.pagesCount) return;
    const last = this.viewer.pagesCount - 1;
    const page = Math.min(Math.max(0, pageIndex), last);
    this.viewer.currentPageNumber = page + 1;
    // pdf.js puts the page flush with the top; the first page keeps the space the screen gives above it.
    if (page === 0 && this.container) this.container.scrollTop = 0;
  }

  /** Scrolls a page to the middle of the view, or to its top when it is taller than the view. */
  centerPage(pageIndex: number): void {
    const container = this.container;
    const pageDiv = this.pageElement(pageIndex);
    if (!container || !pageDiv) {
      this.goToPage(pageIndex);
      return;
    }
    const box = container.getBoundingClientRect();
    const page = pageDiv.getBoundingClientRect();
    const spare = Math.max(0, (box.height - page.height) / 2);
    container.scrollTop += page.top - box.top - spare;
  }

  /** Draws the pages in view now; pdf.js otherwise renders only on scroll, zoom and page init. */
  redrawVisiblePages(): void {
    if (this.viewer?.pagesCount) this.viewer.update();
  }

  /** Draws the pages in view again from scratch, at fewer pixels, and has the watchdog look at them. */
  retryVisiblePages(): void {
    const pages = this.visiblePages();
    if (!pages.length) {
      this.redrawVisiblePages();
      return;
    }
    this.redrawAtLowerScale(pages);
    this.scheduleWatchdog(true);
  }

  scrollToTop(): void {
    this.currentPage.set(0);
    this.container?.scrollTo({ top: 0 });
    if (this.viewer?.pagesCount) this.viewer.currentPageNumber = 1;
  }

  /**
   * Scrolls a field into the middle of the part of the view that can be seen, keeping the zoom.
   * A host whose own bar covers the scroller's top or bottom declares it on any ancestor with
   * `--pdf-reveal-inset-top` / `--pdf-reveal-inset-bottom` (px).
   */
  revealRect(pageIndex: number, rect: PdfRect): void {
    const container = this.container;
    const pageDiv = this.pageElement(pageIndex);
    if (!container || !pageDiv) return;
    const box = container.getBoundingClientRect();
    const page = pageDiv.getBoundingClientRect();
    const style = getComputedStyle(container);
    // Boxes are measured against the layout viewport; while the page is pinch-zoomed (WebKit
    // ignores user-scalable=no) the part a person sees starts at the visual viewport's offset.
    const seen = window.visualViewport;
    const scale = this.pageScale(pageIndex);
    const target = revealScroll({
      scrollTop: container.scrollTop,
      scrollLeft: container.scrollLeft,
      scrollHeight: container.scrollHeight,
      scrollWidth: container.scrollWidth,
      clientHeight: container.clientHeight,
      clientWidth: container.clientWidth,
      pageTop: page.top - box.top,
      pageLeft: page.left - box.left,
      pageHeight: page.height,
      pageWidth: page.width,
      rect,
      scale,
      centreY: revealCentre(
        box.top,
        box.top + container.clientHeight,
        seen?.height ?? window.innerHeight,
        parseFloat(style.getPropertyValue('--pdf-reveal-inset-top')) || 0,
        parseFloat(style.getPropertyValue('--pdf-reveal-inset-bottom')) || 0,
        seen?.offsetTop ?? 0
      ),
      centreX: revealCentre(
        box.left,
        box.left + container.clientWidth,
        seen?.width ?? window.innerWidth,
        0,
        0,
        seen?.offsetLeft ?? 0
      ),
    });
    container.scrollTo(target);
    if (this.trace?.enabled) {
      this.trace.record(PdfTraceKind.Reveal, {
        page: pageIndex + 1,
        targetTop: Math.round(target.top),
        targetLeft: Math.round(target.left),
        scale: Math.round(scale * 1000) / 1000,
        zoomPercent: this.zoomPercent(),
        visualScale: Math.round((seen?.scale ?? 1) * 100) / 100,
        visualTop: Math.round(seen?.offsetTop ?? 0),
        visualLeft: Math.round(seen?.offsetLeft ?? 0),
      });
    }
    this.watchVisiblePages();
  }

  /** Screen pixels per PDF point as the viewer draws this page now. */
  private pageScale(pageIndex: number): number {
    const view = this.viewer?.getPageView(pageIndex) as PageViewHandle | undefined;
    const scale = view?.viewport?.scale;
    return scale && scale > 0 ? scale : (this.zoomPercent() ?? 100) / 100;
  }

  /**
   * Looks at the pages in view once they had time to draw: after a reveal, a zoom or another
   * document. Only where canvas memory is tight (Apple mobile) or the trace is on.
   */
  watchVisiblePages(): void {
    if (!isAppleMobile() && !this.trace?.enabled) return;
    this.scheduleWatchdog(false);
  }

  private scheduleWatchdog(isFinalCheck: boolean, isWaiting = false): void {
    if (!isWaiting) this.watchdogWaits = 0;
    if (this.watchdogTimer !== null) clearTimeout(this.watchdogTimer);
    this.watchdogTimer = setTimeout(() => {
      this.watchdogTimer = null;
      this.checkVisiblePages(isFinalCheck);
    }, WATCHDOG_WAIT_MS);
  }

  private checkVisiblePages(isFinalCheck: boolean): void {
    const container = this.container;
    if (!this.viewer?.pagesCount || !container) return;
    const trace = this.trace?.enabled ? this.trace : null;
    const visible = this.visiblePages();
    trace?.record(PdfTraceKind.Settled, {
      scrollTop: Math.round(container.scrollTop),
      scrollHeight: container.scrollHeight,
      clientHeight: container.clientHeight,
      clientWidth: container.clientWidth,
      currentPage: this.currentPage() + 1,
      // Each page in view with its pdf.js rendering state (3 is finished).
      visiblePages: visible
        .map(page => `${page + 1}:${this.viewer?.getPageView(page)?.renderingState ?? '-'}`)
        .join(','),
      ...this.canvasUse(),
    });
    if (!visible.length) {
      this.recoverEmptyView(isFinalCheck);
      return;
    }
    const redraw: number[] = [];
    let checkAgain = false;
    let drawing = false;
    for (const page of visible) {
      const state = this.pageCanvasState(page);
      const problem = pageCanvasProblem(state);
      if (problem === PdfPageCanvasProblem.None) continue;
      if (problem === PdfPageCanvasProblem.StillDrawing) drawing = true;
      const action = watchdogAction(problem, this.redrawnPages.has(page), isFinalCheck);
      trace?.record(PdfTraceKind.Watchdog, {
        page: page + 1,
        problem,
        action,
        alert: watchdogAlerts(action),
        canvasWidth: state.canvasWidth,
        canvasHeight: state.canvasHeight,
      });
      if (action === PdfWatchdogAction.CheckAgain) checkAgain = true;
      if (action === PdfWatchdogAction.Redraw) redraw.push(page);
    }
    if (redraw.length) this.redrawAtLowerScale(redraw);
    if (redraw.length || checkAgain) this.scheduleWatchdog(true);
    else if (drawing && this.watchdogWaits < WATCHDOG_MAX_WAITS) {
      this.watchdogWaits += 1;
      this.scheduleWatchdog(true, true);
    }
  }

  /** Whether the viewer is drawing another page, or the view moved too recently for it to have started this one. */
  private isWaitingInLine(pageIndex: number): boolean {
    if (performance.now() - this.scrollAt < WATCHDOG_WAIT_MS) return true;
    const count = this.viewer?.pagesCount ?? 0;
    for (let page = 0; page < count; page++) {
      if (page === pageIndex) continue;
      const state = this.pageView(page)?.renderingState;
      if (state === RENDERING_RUNNING || state === RENDERING_PAUSED) return true;
    }
    return false;
  }

  /**
   * No page in view although a document is shown: the scroller was hidden or had no size when the
   * view last moved (a closing sheet or dialog), and pdf.js draws nothing until the next scroll.
   */
  private recoverEmptyView(isFinalCheck: boolean): void {
    const container = this.container;
    if (!container) return;
    const action = watchdogAction(PdfPageCanvasProblem.NoPageInView, false, isFinalCheck);
    this.trace?.record(PdfTraceKind.Watchdog, {
      problem: PdfPageCanvasProblem.NoPageInView,
      action,
      alert: isFinalCheck && container.clientHeight > 0,
    });
    if (action !== PdfWatchdogAction.Redraw || !container.clientHeight) return;
    this.viewer?.update();
    this.scheduleWatchdog(true);
  }

  private pageCanvasState(pageIndex: number): PageCanvasState {
    const view = this.viewer?.getPageView(pageIndex) as PageViewHandle | undefined;
    const canvas = view?.canvas ?? null;
    const finished = view?.renderingState === RENDERING_FINISHED;
    let hasContext = true;
    // Asked only of a finished canvas: pdf.js picks the context's options on its own first call.
    if (finished && canvas?.width && canvas.height) {
      try {
        hasContext = !!canvas.getContext('2d');
      } catch {
        hasContext = false;
      }
    }
    return {
      renderingState: view?.renderingState,
      hasCanvas: !!canvas,
      canvasWidth: canvas?.width ?? 0,
      canvasHeight: canvas?.height ?? 0,
      hasContext,
      renderFailed: this.failedPages.has(pageIndex),
      waitingInLine: !finished && this.isWaitingInLine(pageIndex),
    };
  }

  private platform(): PdfViewerPlatform {
    return viewerPlatform(isAppleMobile(), navigator.userAgent);
  }

  private pageView(pageIndex: number): PageViewHandle | undefined {
    return this.viewer?.getPageView(pageIndex) as PageViewHandle | undefined;
  }

  /** Pages whose element carries `TEXT_NEAR_ATTRIBUTE` now. */
  private readonly textNear = new Set<number>();

  private textNearTimer: ReturnType<typeof setTimeout> | null = null;

  /**
   * A page that left the view loses its text layer at once. A page that came into view gets it
   * once the view has rested, in a task of its own, so its canvas shows first and a scroll that
   * passes pages never pays for their text.
   */
  private markTextNear(): void {
    const near = new Set(textNearPages(this.visiblePages(), this.viewer?.pagesCount ?? 0));
    for (const page of [...this.textNear]) {
      if (near.has(page)) continue;
      this.pageElement(page)?.removeAttribute(TEXT_NEAR_ATTRIBUTE);
      this.textNear.delete(page);
    }
    if (this.textNearTimer !== null) clearTimeout(this.textNearTimer);
    this.textNearTimer = setTimeout(() => {
      this.textNearTimer = null;
      if (this.isScrollingFast()) return this.markTextNear();
      for (const page of textNearPages(this.visiblePages(), this.viewer?.pagesCount ?? 0)) {
        const element = this.pageElement(page);
        if (!element) continue;
        if (!element.hasAttribute(TEXT_NEAR_ATTRIBUTE)) element.setAttribute(TEXT_NEAR_ATTRIBUTE, '');
        this.textNear.add(page);
      }
    }, TEXT_NEAR_DELAY_MS);
  }

  /** While a search is open every text layer is rendered: pdf.js scrolls to a hit by its span. */
  private showAllText(isOn: boolean): void {
    const viewer = this.viewer?.viewer as HTMLElement | undefined;
    if (isOn) viewer?.setAttribute(TEXT_ALL_ATTRIBUTE, '');
    else viewer?.removeAttribute(TEXT_ALL_ATTRIBUTE);
  }

  private visibleRange(): PageRange | null {
    const visible = this.visiblePages();
    if (!visible.length) return null;
    return { first: Math.min(...visible), last: Math.max(...visible) };
  }

  private isScrollingFast(): boolean {
    return isFastScroll(
      this.scrollPixelsPerSecond,
      performance.now() - this.scrollAt,
      this.container?.clientHeight ?? 0
    );
  }

  private isDrawingVisiblePage(): boolean {
    return this.visiblePages().some(
      page =>
        this.pageView(page)?.renderingState !== RENDERING_FINISHED && !this.failedPages.has(page)
    );
  }

  private drawnBudgetBytes(): number {
    const memory = (navigator as Navigator & { deviceMemory?: number }).deviceMemory;
    return drawnPagesBudgetBytes(this.platform(), memory);
  }

  /** The pages the viewer draws on its own account: started, in view, or next in line. */
  private isViewerPage(pageIndex: number): boolean {
    const state = this.pageView(pageIndex)?.renderingState;
    if (state !== undefined && state !== RENDERING_INITIAL) return true;
    const range = this.visibleRange();
    if (!range) return false;
    if (pageIndex >= range.first && pageIndex <= range.last) return true;
    const reach = this.scrollTuning.drawAhead
      ? drawAheadReach(this.platform())
      : { ahead: 0, behind: 0 };
    // pdf.js itself draws one page ahead on every platform.
    return drawAheadPages(range, this.pagesCount(), this.isScrollForward, {
      ahead: Math.max(1, reach.ahead),
      behind: reach.behind,
    }).includes(pageIndex);
  }

  /**
   * pdf.js asks its rendering queue for the next page to draw and gets the pages in view, then
   * one page ahead. With nothing left for it, the queue is handed the pages further ahead, so
   * they are drawn through pdf.js's own queue: a page in view still goes first and pauses them.
   */
  private drawAheadThrough(viewer: PDFViewer): void {
    const queue = (viewer as unknown as { renderingQueue?: RenderingQueueHandle }).renderingQueue;
    this.renderingQueue = queue ?? null;
    if (!queue || typeof queue.getHighestPriority !== 'function') return;
    const own = queue.getHighestPriority.bind(queue);
    queue.getHighestPriority = (visible, views, scrolledDown, ...rest) => {
      // In a fling the pages in view change every frame; drawing each one that flies past keeps
      // the main thread busy and the scroll stutters. They show their preview meanwhile and are
      // drawn once the scroll settles. A page already drawing is left to finish.
      if (this.scrollTuning.holdInFling && this.isScrollingFast() && !this.isDrawingAny(views)) {
        this.drawAheadAfterScroll();
        return null;
      }
      return (
        own(visible, views, scrolledDown, ...rest) ??
        this.nextPageAhead(visible, views, scrolledDown)
      );
    };
  }

  private isDrawingAny(views: PageViewHandle[]): boolean {
    return views.some(view => view?.renderingState === RENDERING_RUNNING);
  }

  private nextPageAhead(
    visible: VisiblePagesHandle,
    views: PageViewHandle[],
    isForward: boolean
  ): PageViewHandle | null {
    if (!this.scrollTuning.drawAhead || !visible?.first || !visible.last) return null;
    const reach = drawAheadReach(this.platform());
    if (!reach.ahead && !reach.behind) return null;
    if (this.isScrollingFast()) {
      this.drawAheadAfterScroll();
      return null;
    }
    const range = { first: visible.first.id - 1, last: visible.last.id - 1 };
    for (const page of drawAheadPages(range, views.length, isForward, reach)) {
      const view = views[page];
      if (!view || view.renderingState === RENDERING_FINISHED) continue;
      if (view.renderingState === RENDERING_INITIAL || view.renderingState === undefined) {
        const pageBytes = canvasBytes(views[range.first]?.canvas);
        this.trimKeptPages(pageBytes);
        if (!fitsDrawnBudget(this.drawnBytes(), pageBytes, this.drawnBudgetBytes())) return null;
        view.div?.setAttribute(DRAWN_AHEAD_ATTRIBUTE, '');
        if (this.trace?.enabled) this.trace.record(PdfTraceKind.DrawAhead, { page: page + 1 });
      }
      return view;
    }
    return null;
  }

  private drawAheadAfterScroll(): void {
    if (this.drawAheadTimer !== null) clearTimeout(this.drawAheadTimer);
    this.drawAheadTimer = setTimeout(() => {
      this.drawAheadTimer = null;
      if (this.viewer?.pagesCount) this.renderingQueue?.renderHighestPriority();
    }, DRAW_AHEAD_RESUME_MS);
  }

  private pageTuneGeneration = 0;

  /**
   * Ids, accessibility and zoom for every page, a slice at a time. The first page is already
   * marked ready; this must not run inside `pagesinit` or a long file never paints.
   */
  private tunePageViews(viewer: PDFViewer, instanceId: string, canvasBudget: number): void {
    const generation = ++this.pageTuneGeneration;
    const count = viewer.pagesCount;
    const stamp = (start: number): number => {
      const end = Math.min(count, start + PAGE_VIEW_TUNE_CHUNK);
      for (let i = start; i < end; i++) {
        const view = viewer.getPageView(i) as
          | { div?: HTMLElement; _accessibilityManager?: unknown; maxCanvasPixels?: number }
          | undefined;
        if (view?.div) view.div.id = pdfShellElementId(instanceId, i);
        if (view) {
          view._accessibilityManager = new FastTextAccessibilityManager();
          // Each page view copied the viewer's budget when it was built, before the page count was known.
          view.maxCanvasPixels = canvasBudget;
        }
      }
      return end;
    };
    const finish = (): void => {
      if (generation !== this.pageTuneGeneration || this.destroyed || this.viewer !== viewer) return;
      this.previews.start(this.shown, previewPlan(this.platform()), this.scrollTuning.previews);
      if ((this.container?.clientWidth ?? 0) > 0) this.applyZoom();
      this.watchVisiblePages();
    };
    const step = (start: number): void => {
      if (generation !== this.pageTuneGeneration || this.destroyed || this.viewer !== viewer) return;
      const end = stamp(start);
      if (end < count) {
        setTimeout(() => step(end), 0);
        return;
      }
      finish();
    };
    const first = stamp(0);
    if (first < count) setTimeout(() => step(first), 0);
    else finish();
  }

  /**
   * pdf.js keeps ten page views drawn and destroys the oldest beyond that. Where memory allows,
   * the engine answers that `destroy` itself and keeps the finished page drawn, so a page that
   * was read once is there on the way back. Not on Apple mobile, whose budget is 0.
   */
  private keepDrawnPages(viewer: PDFViewer): void {
    if (!this.scrollTuning.keepDrawn || this.drawnBudgetBytes() <= 0) return;
    for (let i = 0; i < viewer.pagesCount; i++) {
      const view = viewer.getPageView(i) as PageViewHandle | undefined;
      if (!view || this.releases.has(view)) continue;
      this.releases.set(view, view.destroy.bind(view));
      view.destroy = () => this.keepOrRelease(view);
    }
  }

  private keepOrRelease(view: PageViewHandle): void {
    const page = view.id - 1;
    const isWorthKeeping =
      this.scrollTuning.keepDrawn &&
      view.renderingState === RENDERING_FINISHED &&
      !!view.canvas?.width &&
      // pdf.js frees a detail canvas only of the pages in its own cache.
      !view.detailView &&
      !this.failedPages.has(page);
    if (!isWorthKeeping) {
      this.releaseView(view);
      return;
    }
    this.keptViews.set(page, view);
    this.trimKeptPages(0);
  }

  /** Destroys a page view the way pdf.js does, whether or not the engine answers its `destroy`. */
  private releaseView(view: PageViewHandle): void {
    this.keptViews.delete(view.id - 1);
    const release = this.releases.get(view);
    if (release) release();
    else view.destroy();
  }

  private releaseKeptPages(): void {
    for (const view of [...this.keptViews.values()]) this.releaseView(view);
  }

  /** Every page view that may hold a canvas: pdf.js's cache and the pages kept past it. */
  private drawnViews(): PageViewHandle[] {
    const cached = (
      this.viewer as unknown as { getCachedPageViews?: () => Iterable<PageViewHandle> } | null
    )?.getCachedPageViews?.();
    return [...new Set([...(cached ?? []), ...this.keptViews.values()])];
  }

  private drawnBytes(): number {
    return this.drawnViews().reduce((sum, view) => sum + canvasBytes(view.canvas), 0);
  }

  /** Frees the kept pages farthest from the view until all drawn pages, and `reserveBytes`, fit the budget. */
  private trimKeptPages(reserveBytes: number): void {
    if (!this.keptViews.size) return;
    const kept = [...this.keptViews].map(([page, view]) => ({
      page,
      bytes: canvasBytes(view.canvas),
    }));
    const keptBytes = kept.reduce((sum, entry) => sum + entry.bytes, 0);
    const room = this.drawnBudgetBytes() - (this.drawnBytes() - keptBytes) - reserveBytes;
    const range = this.visibleRange() ?? { first: this.currentPage(), last: this.currentPage() };
    const far = pagesOverCap(kept, range, Math.max(0, room), MAX_KEPT_PAGES);
    for (const page of far) {
      const view = this.keptViews.get(page);
      if (view) this.releaseView(view);
    }
    if (far.length && this.trace?.enabled) {
      this.trace.record(PdfTraceKind.Released, { pages: far.length, ...this.canvasUse() });
    }
  }

  /** Frees every page canvas out of view, then draws the given pages again with fewer pixels. */
  private redrawAtLowerScale(pages: readonly number[]): void {
    const viewer = this.viewer;
    if (!viewer) return;
    this.releaseFarPages(0);
    for (const page of pages) {
      const view = viewer.getPageView(page) as PageViewHandle | undefined;
      if (!view) continue;
      this.redrawnPages.add(page);
      this.failedPages.delete(page);
      const pixels = view.maxCanvasPixels ?? viewer.maxCanvasPixels ?? 0;
      if (pixels > 0) view.maxCanvasPixels = Math.floor(pixels * BLANK_PAGE_RETRY_PIXEL_SHARE);
      view.reset();
    }
    viewer.update();
  }

  /**
   * Frees the canvases of drawn pages further than `radius` from the pages in view. pdf.js keeps
   * ten page views drawn however much memory they take; it draws a freed page again when it
   * comes back into view.
   */
  private releaseFarPages(radius: number): void {
    const drawn = this.drawnViews().filter(view => !!view.canvas);
    const far = new Set(
      farPages(
        drawn.map(view => view.id - 1),
        this.visiblePages(),
        radius
      )
    );
    if (!far.size) return;
    for (const view of drawn) {
      if (far.has(view.id - 1)) this.releaseView(view);
    }
    if (this.trace?.enabled) {
      this.trace.record(PdfTraceKind.Released, { pages: far.size, ...this.canvasUse() });
    }
  }

  private noteRendered(pageIndex: number, error: unknown): void {
    if (error) this.failedPages.add(pageIndex);
    else this.failedPages.delete(pageIndex);
    if (!this.trace?.enabled) return;
    const canvas = (this.viewer?.getPageView(pageIndex) as PageViewHandle | undefined)?.canvas;
    this.trace.record(error ? PdfTraceKind.RenderFailed : PdfTraceKind.RenderFinished, {
      page: pageIndex + 1,
      canvasWidth: canvas?.width ?? 0,
      canvasHeight: canvas?.height ?? 0,
      ...(error ? { message: traceErrorText(error) } : {}),
      ...this.canvasUse(),
    });
  }

  /** The canvases in the page now and the memory they hold. */
  private canvasUse(): { canvases: number; megabytes: number } {
    const canvases = this.container?.ownerDocument.querySelectorAll('canvas');
    return { canvases: canvases?.length ?? 0, megabytes: canvases ? canvasMegabytes(canvases) : 0 };
  }

  setZoom(percent: number): void {
    this.isAutomaticZoom.set(false);
    this.zoomPercent.set(Math.max(MIN_ZOOM_PERCENT, Math.min(MAX_ZOOM_PERCENT, percent)));
    this.applyZoom();
  }

  zoomBy(direction: 1 | -1): void {
    const current = this.zoomPercent() ?? 100;
    this.setZoom(Math.round(current / ZOOM_STEP) * ZOOM_STEP + direction * ZOOM_STEP);
  }

  /** Keeps the document point under (clientX, clientY) where it is. */
  zoomAt(percent: number, clientX: number, clientY: number): void {
    const container = this.container;
    const before = this.zoomPercent();
    if (!container || !before) return;
    const rect = container.getBoundingClientRect();
    const ox = clientX - rect.left;
    const oy = clientY - rect.top;
    const x = container.scrollLeft + ox;
    const y = container.scrollTop + oy;
    this.setZoom(percent);
    const ratio = (this.zoomPercent() ?? before) / before;
    container.scrollLeft = x * ratio - ox;
    container.scrollTop = y * ratio - oy;
  }

  fitWidth(): void {
    this.fitMode.set('width');
    this.isAutomaticZoom.set(true);
    this.computeAutomaticZoom();
    this.applyZoom();
  }

  /** Margin kept around the page by the automatic zooms: thin on phones, roomier elsewhere. */
  private padding(width: number): number {
    return width <= NARROW_VIEWER_WIDTH ? NARROW_CONTAINER_PADDING : CONTAINER_PADDING;
  }

  /** The zoom that makes the page as wide as the viewer, as a percentage. */
  fitWidthPercent(): number {
    const size = this.firstPageSize;
    const width = this.container?.clientWidth ?? 0;
    const padding = this.padding(width);
    if (!size || width <= padding) return this.zoomPercent() ?? 100;
    const raw = ((width - padding) / size.width) * 100;
    return Math.max(MIN_ZOOM_PERCENT, Math.min(MAX_ZOOM_PERCENT, raw));
  }

  /** The whole page in view; like the page-wide zoom it fits again when the viewer is resized. */
  fitPage(): void {
    if (!this.firstPageSize || !this.container) return;
    this.fitMode.set('page');
    this.isAutomaticZoom.set(true);
    this.computeAutomaticZoom();
    this.applyZoom();
  }

  onContainerResize(): void {
    const hasSize = !!this.container?.clientHeight && !!this.container.clientWidth;
    const regainedSize = hasSize && !this.containerHadSize;
    this.containerHadSize = hasSize;
    if (regainedSize && this.viewer?.pagesCount) {
      // pdf.js draws on scroll only; pages that came into view while the scroller had no size stay undrawn.
      this.viewer.update();
      this.watchVisiblePages();
    }
    if (!this.isAutomaticZoom() || !this.pagesCount()) return;
    this.computeAutomaticZoom();
    this.applyZoom();
  }

  private computeAutomaticZoom(): void {
    const size = this.firstPageSize;
    const width = this.container?.clientWidth ?? 0;
    const padding = this.padding(width);
    if (!size || width <= padding) return;
    const height = this.container?.clientHeight ?? 0;
    const across = (width - padding) / size.width;
    const raw =
      this.fitMode() === 'page' && height > padding
        ? Math.min(across, (height - padding) / size.height) * 100
        : across * 100;
    const next = Math.max(MIN_ZOOM_PERCENT, Math.min(MAX_ZOOM_PERCENT, raw));
    const current = this.zoomPercent();
    if (current === null || Math.abs(current - next) > AUTOMATIC_ZOOM_EPSILON_PCT) {
      this.zoomPercent.set(next);
    }
  }

  private applyZoom(): void {
    const viewer = this.viewer;
    const percent = this.zoomPercent();
    if (!viewer?.pagesCount || percent === null) return;
    const scale = (percent / 100) * VIEWER_SCALE_PER_ZOOM;
    if (Math.abs(viewer.currentScale - scale) <= 1e-6) return;
    const atTop = this.container?.scrollTop === 0;
    // A kept page holds a canvas of the old zoom.
    this.releaseKeptPages();
    viewer.currentScale = scale;
    // pdf.js realigns the current page flush with the top; a view at the top stays at the top.
    if (atTop && this.container) this.container.scrollTop = 0;
    this.trace?.record(PdfTraceKind.Zoom, { zoomPercent: Math.round(percent) });
    this.watchVisiblePages();
  }

  async destroy(): Promise<void> {
    this.destroyed = true;
    if (this.textNearTimer !== null) clearTimeout(this.textNearTimer);
    this.textNearTimer = null;
    if (this.watchdogTimer !== null) clearTimeout(this.watchdogTimer);
    this.watchdogTimer = null;
    if (this.drawAheadTimer !== null) clearTimeout(this.drawAheadTimer);
    this.drawAheadTimer = null;
    this.container?.removeEventListener('scroll', this.onScroll);
    this.previews.destroy();
    this.releaseKeptPages();
    this.renderingQueue = null;
    try {
      this.viewer?.setDocument(null as never);
    } catch {
      // The viewer may already be torn down with its container.
    }
    this.viewer = null;
    this.shown = null;
    this.pageSizes.clear();
    await Promise.allSettled([...this.tasks].map(task => task.destroy()));
    this.tasks.clear();
  }
}

/** A page's horizontal text runs in shown-page points; with `withBold`, from a copy opened with font details. */
export async function textRunsOf(page: PDFPageProxy, withBold: boolean): Promise<PageTextItem[]> {
  const viewport = page.getViewport({ scale: 1 });
  const content = await page.getTextContent();
  const styles = content.styles as Record<
    string,
    { fontFamily?: string; ascent?: number; descent?: number }
  >;
  const m = viewport.transform;
  const runs: PageTextItem[] = [];
  for (const raw of content.items) {
    const item = raw as {
      str?: string;
      transform?: number[];
      width?: number;
      fontName?: string;
      dir?: string;
    };
    if (typeof item.str !== 'string' || !item.str.trim() || !item.transform) continue;
    const t = item.transform;
    const a = m[0] * t[0] + m[2] * t[1];
    const b = m[1] * t[0] + m[3] * t[1];
    const c = m[0] * t[2] + m[2] * t[3];
    const d = m[1] * t[2] + m[3] * t[3];
    const e = m[0] * t[4] + m[2] * t[5] + m[4];
    const f = m[1] * t[4] + m[3] * t[5] + m[5];
    if (Math.abs(b) > 0.01 * Math.abs(a) || a <= 0) continue;
    const size = Math.hypot(c, d);
    const style = styles[item.fontName ?? ''] ?? {};
    const ascent = style.ascent && style.ascent > 0 ? style.ascent : 0.8;
    const descent = style.descent && style.descent < 0 ? style.descent : -0.2;
    runs.push({
      text: item.str,
      x: e,
      y: f - size * ascent,
      width: runWidth((item.width ?? 0) * (a / Math.hypot(t[0], t[1]) || 1), item.str, size),
      height: size * (ascent - descent),
      size,
      family: style.fontFamily ?? 'sans-serif',
      dir: item.dir === 'rtl' ? 'rtl' : 'ltr',
      ...(withBold ? { bold: fontIsBold(page, item.fontName) } : {}),
    });
  }
  return runs;
}

/** Whether a loaded font is bold: pdf.js's own flag, or a bold weight in its PostScript name. */
function fontIsBold(
  page: { commonObjs: { has(id: string): boolean; get(id: string): unknown } },
  fontName: string | undefined
): boolean {
  if (!fontName) return false;
  try {
    if (!page.commonObjs.has(fontName)) return false;
    const font = page.commonObjs.get(fontName) as {
      bold?: boolean;
      black?: boolean;
      name?: string;
    } | null;
    return (
      !!font &&
      (!!font.bold || !!font.black || /bold|black|heavy|semibold|demi/i.test(font.name ?? ''))
    );
  } catch {
    return false;
  }
}

/** The page indexes `pageBoxes` measures: all of them, or those within `span` of any page in `near`. */
export function pagesToMeasure(
  count: number,
  near: readonly number[] | undefined,
  span: number
): number[] {
  if (!near?.length) return Array.from({ length: count }, (_, page) => page);
  const pages = new Set<number>();
  for (const centre of near) {
    for (let page = Math.max(0, centre - span); page <= Math.min(count - 1, centre + span); page++)
      pages.add(page);
  }
  return [...pages].sort((a, b) => a - b);
}
