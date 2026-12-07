import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import { PdfPageBoxState } from '../../enums/page-box-state.enum';
import { PdfPagePreviewState } from '../../enums/page-preview-state.enum';
import { releaseCanvas } from '../../pdf-canvas-budget';
import { RENDERING_FINISHED, RENDERING_INITIAL } from '../../pdf-page-watchdog';
import {
  PAGE_LOADER_DELAY_MS,
  PAGE_PREVIEW_ATTRIBUTE,
  PAGE_PREVIEW_PROPERTY,
  PAGE_STATE_ATTRIBUTE,
  type PageRange,
  type PreviewPlan,
  nextPreviewPage,
  pageBoxState,
  pagesAway,
  pagesOverCap,
  previewSize,
  previewState,
  previewWindow,
} from '../../pdf-scroll-ahead';

const PREVIEW_TYPE = 'image/jpeg';
const PREVIEW_QUALITY = 0.6;
/**
 * The pause between two pictures made in the background, when the browser has no idle callback
 * (Safari). Long enough for a touch or a scroll to be answered between two page drawings.
 */
const IDLE_GAP_MS = 250;
const IDLE_TIMEOUT_MS = 1000;
/** How long the background work waits before it looks again at a viewer that was busy. */
const BUSY_RETRY_MS = 250;
/** How long a page the viewer was expected to draw is left to it before its picture is drawn here. */
const VIEWER_PAGE_WAIT_MS = 1000;

/** How many times the window radius the pictures reach in the scroll direction. */
const AHEAD_REACH = 3;

const pause = (ms: number): Promise<void> => new Promise(resolve => setTimeout(resolve, ms));

/** What the pictures read from the viewer; pages are 0-based. */
export interface PagePreviewHost {
  pageElement(page: number): HTMLElement | null;
  /** The first and last page in view; null while none is. */
  visibleRange(): PageRange | null;
  isForward(): boolean;
  /** pdf.js's rendering state of the page's canvas. */
  renderingState(page: number): number | undefined;
  renderFailed(page: number): boolean;
  /** The page's finished canvas, or null. */
  drawnCanvas(page: number): HTMLCanvasElement | null;
  /** The viewer draws or is about to draw this page, so its picture comes from that canvas. */
  isViewerPage(page: number): boolean;
  /** A page in view is still drawing, or the person is scrolling fast. */
  isBusy(): boolean;
  /** Called with each picture that was stored, for the diagnostics. */
  stored?(page: number, bytes: number, totalBytes: number, fromViewer: boolean): void;
}

interface Preview {
  url: string;
  bytes: number;
}

function encode(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise(resolve => {
    try {
      canvas.toBlob(resolve, PREVIEW_TYPE, PREVIEW_QUALITY);
    } catch {
      resolve(null);
    }
  });
}

/**
 * Keeps a light picture of each page of the shown document as an encoded image and puts it on
 * the page's element, so a page whose canvas is not drawn (yet, or any more) shows its picture
 * instead of an empty sheet. A picture is copied from the viewer's canvas when the viewer has
 * drawn the page, and drawn small in the background otherwise, the pages nearest the view first.
 * Each page element around the view also says what its box shows, for the loader mark.
 */
export class PdfPagePreviews {
  private document: PDFDocumentProxy | null = null;
  private plan: PreviewPlan | null = null;
  private makesPictures = false;
  private readonly previews = new Map<number, Preview>();
  private totalBytes = 0;
  /** Set once a picture was given up for the cap: from then on only nearer pages are taken. */
  private isFull = false;
  private readonly failed = new Set<number>();
  private readonly copying = new Set<number>();
  /** Pages around the view, whose elements are marked now. */
  private readonly placed = new Set<number>();
  /** When each marked page was first found with nothing to show. */
  private readonly waitingSince = new Map<number, number>();
  private readonly loaderTimers = new Map<number, ReturnType<typeof setTimeout>>();
  private lastRange: PageRange = { first: 0, last: 0 };
  private run = 0;
  private isFilling = false;
  private task: RenderTask | null = null;

  constructor(private readonly host: PagePreviewHost) {}

  /**
   * Starts over for another document; with no document, only forgets the old one. Without
   * `makesPictures` the page elements are still marked, and show the loader mark while they wait.
   */
  start(document: PDFDocumentProxy | null, plan: PreviewPlan | null, makesPictures = true): void {
    this.run++;
    this.isFilling = false;
    this.task?.cancel();
    this.task = null;
    for (const page of [...this.placed]) this.unplace(page);
    for (const preview of this.previews.values()) URL.revokeObjectURL(preview.url);
    this.previews.clear();
    this.totalBytes = 0;
    this.isFull = false;
    this.failed.clear();
    this.copying.clear();
    this.lastRange = { first: 0, last: 0 };
    this.document = document;
    this.plan = document ? plan : null;
    this.makesPictures = !!this.plan && makesPictures;
    this.fill();
  }

  has(page: number): boolean {
    return this.previews.has(page);
  }

  /** The encoded pictures held now, in bytes. */
  bytes(): number {
    return this.totalBytes;
  }

  /** Marks the pages around the view, with their pictures, and clears the pages left behind. */
  viewMoved(): void {
    const plan = this.plan;
    const document = this.document;
    if (!plan || !document) return;
    const range = this.host.visibleRange();
    if (!range) return;
    this.lastRange = range;
    // Every time, not only when the range changes: pdf.js frees a page's canvas without a word.
    const near = previewWindow(range, document.numPages, plan.windowRadius);
    for (let page = near.first; page <= near.last; page++) this.place(page);
    for (const page of [...this.placed]) {
      if (page < near.first || page > near.last) this.unplace(page);
    }
    if (!this.isFilling) this.fill();
  }

  renderStarted(page: number): void {
    if (this.plan) this.place(page);
  }

  /** The viewer finished a page: its canvas covers the picture, and gives one to a page without. */
  rendered(page: number): void {
    if (!this.plan) return;
    this.place(page);
    if (!this.makesPictures) return;
    if (this.previews.has(page) || this.copying.has(page) || this.host.renderFailed(page)) return;
    this.copying.add(page);
    const run = this.run;
    void this.whenIdle().then(async () => {
      try {
        if (run !== this.run || this.previews.has(page)) return;
        const source = this.host.drawnCanvas(page);
        if (!source?.width || !source.height) return;
        await this.copyFrom(source, page, run);
      } finally {
        if (run === this.run) this.copying.delete(page);
      }
    });
  }

  destroy(): void {
    this.start(null, null);
  }

  private async copyFrom(source: HTMLCanvasElement, page: number, run: number): Promise<void> {
    const plan = this.plan;
    if (!plan) return;
    const size = previewSize(source.width, source.height, plan.width);
    const target = source.ownerDocument.createElement('canvas');
    try {
      target.width = size.width;
      target.height = size.height;
      const context = target.getContext('2d');
      if (!context) return;
      context.imageSmoothingQuality = 'high';
      context.drawImage(source, 0, 0, size.width, size.height);
      const blob = await encode(target);
      if (blob && run === this.run) this.store(page, blob, true);
    } catch {
      // The page keeps waiting for a picture drawn in the background.
    } finally {
      releaseCanvas(target);
    }
  }

  /** Draws the pictures the viewer has not supplied, one at a time, while the viewer is at rest. */
  private fill(): void {
    const document = this.document;
    if (!document || !this.makesPictures) return;
    const run = this.run;
    this.isFilling = true;
    void (async () => {
      try {
        for (;;) {
          await this.whenIdle();
          if (run !== this.run) return;
          if (this.host.isBusy()) {
            await pause(BUSY_RETRY_MS);
            if (run !== this.run) return;
            continue;
          }
          let page = this.nextPage(document, false);
          if (page === null) {
            await pause(VIEWER_PAGE_WAIT_MS);
            if (run !== this.run) return;
            if (this.host.isBusy()) continue;
            page = this.nextPage(document, true);
            if (page === null) return;
          }
          await this.draw(document, page, run);
          if (run !== this.run) return;
        }
      } finally {
        if (run === this.run) this.isFilling = false;
      }
    })();
  }

  /** With `withViewerPages`, a page left to the viewer counts once the viewer has not started it. */
  private nextPage(document: PDFDocumentProxy, withViewerPages: boolean): number | null {
    const range = this.host.visibleRange() ?? this.lastRange;
    const settled = new Set<number>([...this.previews.keys(), ...this.failed, ...this.copying]);
    // Only the pages around the view carry their picture, so only those are drawn: a picture of a
    // page far away would cost a full page drawing for nothing, and a long document would be
    // drawn end to end in the background.
    const radius = this.plan?.windowRadius ?? 0;
    let within = radius + 1;
    // The pages a quick scroll passes next get a picture too, so they show it instead of an
    // empty sheet while their canvas waits for the scroll to rest.
    let withinAhead = radius * AHEAD_REACH + 1;
    if (this.isFull) {
      let farthest = 0;
      for (const page of this.previews.keys()) farthest = Math.max(farthest, pagesAway(page, range));
      within = Math.min(within, farthest);
      withinAhead = within;
    }
    for (;;) {
      const page = nextPreviewPage(
        range,
        document.numPages,
        this.host.isForward(),
        settled,
        within,
        withinAhead
      );
      if (page === null) return null;
      const state = this.host.renderingState(page);
      const isLeftToViewer = withViewerPages
        ? state !== undefined && state !== RENDERING_INITIAL
        : this.host.isViewerPage(page);
      if (!isLeftToViewer) return page;
      settled.add(page);
    }
  }

  /** A page that gives no picture is not tried again for this document. */
  private async draw(document: PDFDocumentProxy, pageIndex: number, run: number): Promise<void> {
    const plan = this.plan;
    const owner = this.host.pageElement(pageIndex)?.ownerDocument;
    if (!plan || !owner) {
      this.failed.add(pageIndex);
      return;
    }
    const target = owner.createElement('canvas');
    let page: PDFPageProxy | null = null;
    try {
      page = await document.getPage(pageIndex + 1);
      if (run !== this.run) return;
      const base = page.getViewport({ scale: 1 });
      const size = previewSize(base.width, base.height, plan.width);
      const viewport = page.getViewport({ scale: size.width / base.width });
      target.width = size.width;
      target.height = size.height;
      this.task = page.render({ canvas: target, viewport });
      await this.task.promise;
      const blob = size.width ? await encode(target) : null;
      if (run !== this.run) return;
      if (blob?.size) this.store(pageIndex, blob, false);
      else this.failed.add(pageIndex);
    } catch {
      if (run === this.run) this.failed.add(pageIndex);
    } finally {
      this.task = null;
      // The viewer's drawing of the page reads the same page objects.
      if (!this.host.isViewerPage(pageIndex)) page?.cleanup();
      releaseCanvas(target);
    }
  }

  private store(page: number, blob: Blob, fromViewer: boolean): void {
    const plan = this.plan;
    if (!plan || !blob.size) return;
    this.discard(page);
    this.previews.set(page, { url: URL.createObjectURL(blob), bytes: blob.size });
    this.totalBytes += blob.size;
    const range = this.host.visibleRange() ?? this.lastRange;
    const over = pagesOverCap(
      [...this.previews].map(([stored, preview]) => ({ page: stored, bytes: preview.bytes })),
      range,
      plan.capBytes
    );
    for (const far of over) this.discard(far);
    if (over.length) this.isFull = true;
    if (over.includes(page)) return;
    this.host.stored?.(page, blob.size, this.totalBytes, fromViewer);
    const document = this.document;
    if (document) {
      const near = previewWindow(range, document.numPages, plan.windowRadius);
      if (page >= near.first && page <= near.last) this.place(page);
    }
  }

  private discard(page: number): void {
    const preview = this.previews.get(page);
    if (!preview) return;
    this.previews.delete(page);
    this.totalBytes -= preview.bytes;
    if (this.placed.has(page)) this.place(page);
    URL.revokeObjectURL(preview.url);
  }

  private place(page: number): void {
    const element = this.host.pageElement(page);
    if (!element) return;
    this.placed.add(page);
    const preview = this.previews.get(page);
    const isFinished = this.host.renderingState(page) === RENDERING_FINISHED;
    const hasDrawing = !!element.querySelector('.canvasWrapper canvas');
    const state = previewState({
      hasPreview: !!preview,
      isFinished,
      hasFailed: this.host.renderFailed(page),
      wasShown: element.getAttribute(PAGE_PREVIEW_ATTRIBUTE) === PdfPagePreviewState.Shown,
      hasDrawing,
    });
    if (preview) {
      const image = `url("${preview.url}")`;
      if (element.style.getPropertyValue(PAGE_PREVIEW_PROPERTY) !== image) {
        element.style.setProperty(PAGE_PREVIEW_PROPERTY, image);
      }
      if (element.getAttribute(PAGE_PREVIEW_ATTRIBUTE) !== state) {
        element.setAttribute(PAGE_PREVIEW_ATTRIBUTE, state);
      }
    } else {
      element.removeAttribute(PAGE_PREVIEW_ATTRIBUTE);
      element.style.removeProperty(PAGE_PREVIEW_PROPERTY);
    }
    this.markBox(page, element, isFinished, hasDrawing, state === PdfPagePreviewState.Shown);
  }

  private markBox(
    page: number,
    element: HTMLElement,
    isFinished: boolean,
    hasDrawing: boolean,
    isPreviewShown: boolean
  ): void {
    const now = performance.now();
    const elapsedMs = now - (this.waitingSince.get(page) ?? now);
    const box = pageBoxState({ isFinished, hasDrawing, isPreviewShown, elapsedMs });
    const hasNothing = box === PdfPageBoxState.Waiting || box === PdfPageBoxState.Loading;
    if (!hasNothing) this.waitingSince.delete(page);
    else if (!this.waitingSince.has(page)) this.waitingSince.set(page, now);
    if (box !== PdfPageBoxState.Waiting) {
      this.clearLoaderTimer(page);
    } else if (!this.loaderTimers.has(page)) {
      const run = this.run;
      this.loaderTimers.set(
        page,
        setTimeout(() => {
          this.loaderTimers.delete(page);
          if (run === this.run && this.placed.has(page)) this.place(page);
        }, PAGE_LOADER_DELAY_MS - elapsedMs)
      );
    }
    if (element.getAttribute(PAGE_STATE_ATTRIBUTE) !== box) {
      element.setAttribute(PAGE_STATE_ATTRIBUTE, box);
    }
  }

  private clearLoaderTimer(page: number): void {
    const timer = this.loaderTimers.get(page);
    if (timer === undefined) return;
    clearTimeout(timer);
    this.loaderTimers.delete(page);
  }

  private unplace(page: number): void {
    if (!this.placed.delete(page)) return;
    this.waitingSince.delete(page);
    this.clearLoaderTimer(page);
    const element = this.host.pageElement(page);
    element?.removeAttribute(PAGE_PREVIEW_ATTRIBUTE);
    element?.removeAttribute(PAGE_STATE_ATTRIBUTE);
    element?.style.removeProperty(PAGE_PREVIEW_PROPERTY);
  }

  private whenIdle(): Promise<void> {
    return new Promise(resolve => {
      const idle = (
        globalThis as {
          requestIdleCallback?: (run: () => void, options?: { timeout: number }) => number;
        }
      ).requestIdleCallback;
      if (typeof idle === 'function') idle(() => resolve(), { timeout: IDLE_TIMEOUT_MS });
      else setTimeout(resolve, IDLE_GAP_MS);
    });
  }
}
