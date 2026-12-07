import { Injectable } from '@angular/core';
import type { PDFDocumentProxy, PDFPageProxy, RenderTask } from 'pdfjs-dist';
import { environment } from '../../../../../environments/environment';
import type {
  ThumbJob,
  ThumbImage,
  RenderedPageLookup,
  OverlayLookup,
} from '../../types/pdf-thumbnails.types';
import { THUMB_STATE_ATTRIBUTE, type ThumbnailTuning } from '../../constants/thumbnails.constants';
import { releaseCanvas } from '../../pdf-canvas-budget';
import { isAppleMobile } from 'src/app/shared/utils/is-apple-mobile';
export type { RenderedPageLookup, OverlayLookup, ThumbOverlay } from '../../types/pdf-thumbnails.types';

const THUMB_SCALE = 0.2;
const MAX_PIXEL_RATIO = 2;
const WINDOW_RADIUS = 12;
const WIDE_WINDOW_RADIUS = 24;
/** Drawn thumbnails kept for rows that come back; about 300 KB each at the largest ratio. */
const CACHE_LIMIT = 120;
const LONG_CACHE_LIMIT = 300;
/** On Apple mobile the kept pictures share WebKit's tight graphics memory with the page canvases. */
const APPLE_MOBILE_CACHE_LIMIT = 24;
/** Decoded field images kept while thumbnails are painted over them. */
const IMAGE_LIMIT = 24;
/** A draft is drawn at half a CSS pixel per pixel: a sixteenth of the sharp picture's work on a 2x screen. */
const DRAFT_RATIO = 0.5;
/** Drafts kept, about 20 KB each, so a long file's pages show at once on the way back. */
const DRAFT_LIMIT = 1500;
/** A scroll still moving makes a new request before this passes, and only the last one draws. */
const SETTLE_MS = 50;
/** The pause between two drafts prepared in the background, when the browser has no idle callback. */
const IDLE_GAP_MS = 30;

type Quality = 'draft' | 'full';
type QueuedJob = ThumbJob & { quality: Quality };

const canvasIdOf = (attachment: number | undefined, pageIndex: number): string =>
  attachment === undefined
    ? `thumbnail-canvas-uploaded-${pageIndex}`
    : `thumbnail-canvas-attachment-${attachment}-${pageIndex}`;

/** Page numbers from `lo` to `hi`, the ones nearest `center` first. */
export function nearestFirst(lo: number, hi: number, center: number): number[] {
  const pages: number[] = [];
  for (let i = lo; i <= hi; i++) pages.push(i);
  return pages.sort((a, b) => Math.abs(a - center) - Math.abs(b - center) || a - b);
}

/**
 * Draws rail thumbnails one at a time, only for the rows that exist right now. A drawn page is
 * kept, so a row that is recreated (switching files, scrolling back) is painted at once, and a
 * page the viewer has already drawn is copied from it instead of rendered again.
 */
@Injectable()
export class PdfThumbnails {
  private tuning: ThumbnailTuning = { ...environment.pdfEditor.thumbnails };
  private drawn = new WeakMap<HTMLCanvasElement, PDFDocumentProxy>();
  /** Canvases showing a draft of their page, still waiting for the sharp picture. */
  private drafted = new WeakMap<HTMLCanvasElement, PDFDocumentProxy>();
  private readonly queue = new Map<string, QueuedJob>();
  private readonly cache = new Map<string, ThumbImage>();
  private readonly drafts = new Map<string, ThumbImage>();
  private readonly documentKeys = new WeakMap<PDFDocumentProxy, string>();
  private nextDocumentKey = 0;
  private keptEpoch = 0;
  /** Counts the requests, so background work started for an older one stops. */
  private requestEpoch = 0;
  private settle: ReturnType<typeof setTimeout> | null = null;
  private renderedPage: RenderedPageLookup = () => null;
  private overlaysOf: OverlayLookup = () => [];
  private readonly placed = new WeakMap<
    HTMLCanvasElement,
    { document: PDFDocumentProxy; attachment: number | undefined; pageIndex: number }
  >();
  /** How often each canvas had its page painted, so a slow overlay never lands on a newer paint. */
  private readonly paints = new WeakMap<HTMLCanvasElement, number>();
  /** The overlays each canvas was last painted with. */
  private readonly painted = new WeakMap<HTMLCanvasElement, string>();
  private readonly images = new Map<string, Promise<HTMLImageElement | null>>();
  private task: RenderTask | null = null;
  private drawing: HTMLCanvasElement | null = null;
  private running = false;
  private destroyed = false;

  /** Switches the speed-ups; the environment sets them, and a screen or a test may narrow them. */
  useTuning(tuning: Partial<ThumbnailTuning>): void {
    this.tuning = { ...this.tuning, ...tuning };
  }

  useRenderedPages(lookup: RenderedPageLookup): void {
    this.renderedPage = lookup;
  }

  useOverlays(lookup: OverlayLookup): void {
    this.overlaysOf = lookup;
  }

  /** Paints the applied images again on the thumbnails that are drawn, after a field's image changed. */
  refreshOverlays(root: HTMLElement): void {
    for (const canvas of root.querySelectorAll<HTMLCanvasElement>(
      'canvas[id^="thumbnail-canvas-"]'
    )) {
      const spot = this.placed.get(canvas);
      if (!spot || this.drawn.get(canvas) !== spot.document) continue;
      const key = this.overlaysOf(spot.attachment, spot.pageIndex)
        .map(overlay => overlay.key)
        .join('|');
      if (key === (this.painted.get(canvas) ?? '')) continue;
      this.paintKept(spot.document, spot.pageIndex, canvas, spot.attachment);
    }
  }

  request(
    root: HTMLElement,
    document: PDFDocumentProxy | null | undefined,
    attachment: number | undefined,
    lo: number,
    hi: number
  ): void {
    if (!document) return;
    this.requestEpoch++;
    this.queue.clear();
    if (this.drawing && !this.drawing.isConnected) this.task?.cancel();
    const first = Math.max(0, lo);
    const last = Math.min(hi, document.numPages - 1);
    const center = Math.round((first + last) / 2);
    const order = this.tuning.skipFastScroll
      ? nearestFirst(first, last, center)
      : nearestFirst(first, last, first);
    const sharp: QueuedJob[] = [];
    for (const i of order) {
      const canvasId = canvasIdOf(attachment, i);
      const canvas = root.querySelector<HTMLCanvasElement>(`[id="${canvasId}"]`);
      if (!canvas || this.drawn.get(canvas) === document) continue;
      if (!this.isShown(canvas)) continue;
      if (this.paintKept(document, i, canvas, attachment)) continue;
      const job = { document, canvasId, attachment, pageIndex: i };
      if (this.tuning.draftFirst && this.drafted.get(canvas) !== document) {
        this.queue.set(`${canvasId}:draft`, { ...job, quality: 'draft' });
      }
      sharp.push({ ...job, quality: 'full' });
    }
    for (const job of sharp) this.queue.set(`${job.canvasId}:full`, job);
    this.startDrain(root, document, center);
  }

  requestAround(
    root: HTMLElement,
    document: PDFDocumentProxy | null | undefined,
    attachment: number | undefined,
    center: number
  ): void {
    const radius = this.tuning.widePrefetch ? WIDE_WINDOW_RADIUS : WINDOW_RADIUS;
    this.request(root, document, attachment, center - radius, center + radius);
  }

  /** Kept pictures are on the canvases already; the drawing waits for the scroll to settle. */
  private startDrain(root: HTMLElement, document: PDFDocumentProxy, center: number): void {
    if (this.settle !== null) clearTimeout(this.settle);
    this.settle = null;
    const run = (): void => {
      this.settle = null;
      void this.drain(root).then(() => this.fillWhileIdle(document, center));
    };
    if (this.tuning.skipFastScroll && this.queue.size) this.settle = setTimeout(run, SETTLE_MS);
    else run();
  }

  private async drain(root: HTMLElement): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      while (this.queue.size) {
        const [key, job] = this.queue.entries().next().value as [string, QueuedJob];
        this.queue.delete(key);
        const canvas = root.querySelector<HTMLCanvasElement>(`[id="${job.canvasId}"]`);
        if (!canvas || this.drawn.get(canvas) === job.document) continue;
        if (!this.isShown(canvas)) continue;
        if (job.quality === 'draft') {
          if (this.drafted.get(canvas) !== job.document) await this.drawDraft(job, canvas);
          continue;
        }
        if (this.paintKept(job.document, job.pageIndex, canvas, job.attachment)) continue;
        await this.draw(job, canvas);
      }
    } finally {
      this.running = false;
    }
  }

  /** Paints a kept or viewer-drawn page; false when the page still has to be rendered. */
  private paintKept(
    document: PDFDocumentProxy,
    pageIndex: number,
    canvas: HTMLCanvasElement,
    attachment: number | undefined
  ): boolean {
    const key = this.cacheKey(document, pageIndex);
    const kept = this.cache.get(key);
    if (kept) {
      if (!this.paint(canvas, kept, kept.width / this.ratio(), kept.height / this.ratio())) {
        return false;
      }
      this.cache.delete(key);
      this.cache.set(key, kept);
      this.drawn.set(canvas, document);
      this.afterPage(canvas, document, attachment, pageIndex);
      return true;
    }
    const rendered = this.renderedPage(document, pageIndex);
    if (rendered) {
      const width = Math.floor(rendered.width * THUMB_SCALE);
      const height = Math.floor(rendered.height * THUMB_SCALE);
      if (width && height && this.paint(canvas, rendered.canvas, width, height)) {
        this.drawn.set(canvas, document);
        this.keep(key, canvas);
        this.afterPage(canvas, document, attachment, pageIndex);
        return true;
      }
    }
    this.paintDraft(document, key, canvas);
    return false;
  }

  /** Shows the kept draft of a page until its sharp picture is drawn. */
  private paintDraft(document: PDFDocumentProxy, key: string, canvas: HTMLCanvasElement): void {
    if (!this.tuning.draftFirst || this.drafted.get(canvas) === document) return;
    const draft = this.drafts.get(key);
    if (!draft) return;
    if (this.paint(canvas, draft, draft.width / DRAFT_RATIO, draft.height / DRAFT_RATIO)) {
      this.drafted.set(canvas, document);
    }
  }

  private paint(
    canvas: HTMLCanvasElement,
    image: CanvasImageSource,
    cssWidth: number,
    cssHeight: number
  ): boolean {
    const ratio = this.ratio();
    canvas.width = Math.ceil(cssWidth * ratio);
    canvas.height = Math.ceil(cssHeight * ratio);
    const context = canvas.getContext('2d');
    if (!context) return false;
    canvas.style.width = `${Math.floor(cssWidth)}px`;
    canvas.style.height = `${Math.floor(cssHeight)}px`;
    context.imageSmoothingQuality = 'high';
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    canvas.setAttribute(THUMB_STATE_ATTRIBUTE, 'ready');
    return true;
  }

  private async draw(job: ThumbJob, canvas: HTMLCanvasElement): Promise<void> {
    // A canvas showing its draft keeps it on screen while the sharp picture is drawn beside it.
    const hasDraft = this.drafted.get(canvas) === job.document;
    const target = hasDraft ? canvas.ownerDocument.createElement('canvas') : canvas;
    let page: PDFPageProxy | null = null;
    this.drawing = canvas;
    if (!hasDraft) canvas.setAttribute(THUMB_STATE_ATTRIBUTE, 'loading');
    try {
      page = await job.document.getPage(job.pageIndex + 1);
      const viewport = page.getViewport({ scale: THUMB_SCALE });
      const ratio = this.ratio();
      const cssWidth = Math.floor(viewport.width);
      const cssHeight = Math.floor(viewport.height);
      target.width = Math.ceil(cssWidth * ratio);
      target.height = Math.ceil(cssHeight * ratio);
      if (!hasDraft) {
        canvas.style.width = `${cssWidth}px`;
        canvas.style.height = `${cssHeight}px`;
      }
      this.task = page.render({
        canvas: target,
        viewport,
        transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
      });
      await this.task.promise;
      if (hasDraft && !this.paint(canvas, target, cssWidth, cssHeight)) return;
      this.drawn.set(canvas, job.document);
      canvas.setAttribute(THUMB_STATE_ATTRIBUTE, 'ready');
      this.keep(this.cacheKey(job.document, job.pageIndex), canvas);
      this.afterPage(canvas, job.document, job.attachment, job.pageIndex);
    } catch {
      // A cancelled or failed thumbnail stays blank and is retried when its row comes back.
    } finally {
      this.task = null;
      this.drawing = null;
      page?.cleanup();
      if (target !== canvas) releaseCanvas(target);
    }
  }

  /** The quick, light picture of a page: on its canvas when it has one, and kept for later. */
  private async drawDraft(job: ThumbJob, canvas: HTMLCanvasElement | null): Promise<void> {
    const key = this.cacheKey(job.document, job.pageIndex);
    const owner = canvas?.ownerDocument ?? (typeof document === 'undefined' ? null : document);
    if (!owner) return;
    const target = owner.createElement('canvas');
    let page: PDFPageProxy | null = null;
    let kept: Promise<void> | null = null;
    if (canvas) this.drawing = canvas;
    try {
      page = await job.document.getPage(job.pageIndex + 1);
      const viewport = page.getViewport({ scale: THUMB_SCALE });
      const cssWidth = Math.floor(viewport.width);
      const cssHeight = Math.floor(viewport.height);
      target.width = Math.max(1, Math.ceil(cssWidth * DRAFT_RATIO));
      target.height = Math.max(1, Math.ceil(cssHeight * DRAFT_RATIO));
      const task = page.render({
        canvas: target,
        viewport,
        transform: [DRAFT_RATIO, 0, 0, DRAFT_RATIO, 0, 0],
      });
      if (canvas) this.task = task;
      await task.promise;
      kept = this.keepDraft(key, target);
      if (
        canvas &&
        canvas.isConnected &&
        this.drawn.get(canvas) !== job.document &&
        this.paint(canvas, target, cssWidth, cssHeight)
      ) {
        this.drafted.set(canvas, job.document);
      }
    } catch {
      // A cancelled or failed draft leaves the row to its sharp picture.
    } finally {
      if (canvas) {
        this.task = null;
        this.drawing = null;
      }
      page?.cleanup();
      void (kept ?? Promise.resolve()).then(() => releaseCanvas(target));
    }
  }

  /**
   * With nothing left to draw, prepares drafts of the pages around the ones on screen, nearest
   * first, so a scroll in either direction finds a picture waiting. A new request ends it.
   */
  private async fillWhileIdle(document: PDFDocumentProxy, center: number): Promise<void> {
    if (!this.tuning.idleFill || !this.tuning.draftFirst) return;
    const epoch = this.requestEpoch;
    const kept = this.keptEpoch;
    const stale = (): boolean =>
      this.destroyed || epoch !== this.requestEpoch || kept !== this.keptEpoch;
    for (const pageIndex of nearestFirst(0, document.numPages - 1, center)) {
      if (stale() || this.drafts.size >= DRAFT_LIMIT) return;
      const key = this.cacheKey(document, pageIndex);
      if (this.drafts.has(key) || this.cache.has(key)) continue;
      await this.whenIdle();
      if (stale()) return;
      await this.drawDraft({ document, canvasId: '', attachment: undefined, pageIndex }, null);
    }
  }

  private whenIdle(): Promise<void> {
    return new Promise(resolve => {
      const idle = (globalThis as { requestIdleCallback?: (run: () => void) => number })
        .requestIdleCallback;
      if (typeof idle === 'function') idle(() => resolve());
      else setTimeout(resolve, IDLE_GAP_MS);
    });
  }

  /** Called once a page is on the canvas (and kept without the images): draws the applied images over it. */
  private afterPage(
    canvas: HTMLCanvasElement,
    document: PDFDocumentProxy,
    attachment: number | undefined,
    pageIndex: number
  ): void {
    this.placed.set(canvas, { document, attachment, pageIndex });
    const paint = (this.paints.get(canvas) ?? 0) + 1;
    this.paints.set(canvas, paint);
    void this.paintOverlays(canvas, attachment, pageIndex, paint);
  }

  private async paintOverlays(
    canvas: HTMLCanvasElement,
    attachment: number | undefined,
    pageIndex: number,
    paint: number
  ): Promise<void> {
    const overlays = this.overlaysOf(attachment, pageIndex);
    this.painted.set(canvas, overlays.map(overlay => overlay.key).join('|'));
    if (!overlays.length) return;
    const draws = await Promise.all(
      overlays.map(overlay => overlay.prepare(src => this.imageOf(src)).catch(() => null))
    );
    const context = canvas.getContext('2d');
    if (!context || this.paints.get(canvas) !== paint) return;
    const scale = THUMB_SCALE * this.ratio();
    context.imageSmoothingQuality = 'high';
    for (const draw of draws) {
      if (!draw) continue;
      context.save();
      draw(context, scale);
      context.restore();
    }
  }

  private imageOf(src: string): Promise<HTMLImageElement | null> {
    let loading = this.images.get(src);
    if (!loading) {
      loading = new Promise(resolve => {
        const image = new Image();
        image.onload = () => resolve(image);
        image.onerror = () => resolve(null);
        image.src = src;
      });
      this.images.set(src, loading);
      if (this.images.size > IMAGE_LIMIT) this.images.delete(this.images.keys().next().value as string);
    }
    return loading;
  }

  private keep(key: string, canvas: HTMLCanvasElement): void {
    const limit = isAppleMobile()
      ? APPLE_MOBILE_CACHE_LIMIT
      : this.tuning.keepLonger
        ? LONG_CACHE_LIMIT
        : CACHE_LIMIT;
    void this.store(this.cache, key, canvas, limit);
  }

  private keepDraft(key: string, canvas: HTMLCanvasElement): Promise<void> {
    return this.store(this.drafts, key, canvas, DRAFT_LIMIT);
  }

  /** Resolves once the picture is copied, after which the source canvas is no longer read. */
  private store(
    kept: Map<string, ThumbImage>,
    key: string,
    canvas: HTMLCanvasElement,
    limit: number
  ): Promise<void> {
    if (!canvas.width || !canvas.height) return Promise.resolve();
    const epoch = this.keptEpoch;
    const add = (image: ThumbImage): void => {
      if (epoch !== this.keptEpoch || this.destroyed) {
        if ('close' in image) image.close();
        return;
      }
      this.evict(kept, key);
      kept.set(key, image);
      while (kept.size > limit) this.evict(kept, kept.keys().next().value as string);
    };
    if (typeof createImageBitmap === 'function') {
      return createImageBitmap(canvas).then(add, () => undefined);
    }
    const copy = canvas.ownerDocument.createElement('canvas');
    copy.width = canvas.width;
    copy.height = canvas.height;
    const context = copy.getContext('2d');
    if (!context) {
      releaseCanvas(copy);
      return Promise.resolve();
    }
    context.drawImage(canvas, 0, 0);
    add(copy);
    return Promise.resolve();
  }

  private evict(kept: Map<string, ThumbImage>, key: string): void {
    const image = kept.get(key);
    if (!image) return;
    kept.delete(key);
    if ('close' in image) image.close();
    else releaseCanvas(image);
  }

  private evictAll(): void {
    for (const kept of [this.cache, this.drafts]) {
      for (const key of [...kept.keys()]) this.evict(kept, key);
    }
  }

  /** Two loads of the same file share a key, so its thumbnails survive the file being reopened. */
  private cacheKey(document: PDFDocumentProxy, pageIndex: number): string {
    let key = this.documentKeys.get(document);
    if (!key) {
      key = document.fingerprints?.[0] || `document-${++this.nextDocumentKey}`;
      this.documentKeys.set(document, key);
    }
    return `${key}:${pageIndex}`;
  }

  /**
   * A rail inside a collapsed or hidden panel has no layout box; drawing it would only compete with
   * the viewer. Its rows are requested again when the panel opens.
   */
  private isShown(canvas: HTMLCanvasElement): boolean {
    // Without layout (unit tests, prerendering) every box measures zero, so nothing is skipped.
    if (canvas.ownerDocument.documentElement.clientHeight === 0) return true;
    const panel = canvas.closest<HTMLElement>('.thumbnail-body') ?? canvas;
    return panel.clientHeight > 0 && panel.clientWidth > 0;
  }

  private ratio(): number {
    return Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
  }

  /** Page changes keep the file's fingerprint, so the kept and drawn pictures no longer match their pages. */
  forgetKept(): void {
    this.keptEpoch++;
    this.requestEpoch++;
    this.drawn = new WeakMap();
    this.drafted = new WeakMap();
    this.queue.clear();
    this.evictAll();
  }

  destroy(): void {
    this.destroyed = true;
    this.requestEpoch++;
    if (this.settle !== null) clearTimeout(this.settle);
    this.settle = null;
    this.queue.clear();
    this.task?.cancel();
    this.evictAll();
  }
}
