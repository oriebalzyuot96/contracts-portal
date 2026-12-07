import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { Job } from '../../models/page-grid-job.model';

const CACHE_LIMIT = 160;
const MAX_PIXEL_RATIO = 2;
/**
 * Draws the grid's page pictures one at a time into the canvases that exist right now. A canvas
 * that left the screen before its turn is skipped, and a drawn page is kept so scrolling back
 * paints it at once.
 */
export class PageGridRenderer {
  private readonly queue: Job[] = [];
  private readonly kept = new Map<string, ImageBitmap>();
  private running = false;
  private stopped = false;

  /** Paints `page` into `canvas`, fitted to `box`; `revision` tells a page that changed from one that did not. */
  request(
    canvas: HTMLCanvasElement,
    document: PDFDocumentProxy,
    page: number,
    box: { width: number; height: number },
    revision: number
  ): void {
    const key = `${revision}:${page}:${Math.round(box.width)}x${Math.round(box.height)}`;
    // Dragging the size slider asks for the same canvas at many sizes; only the last one is drawn.
    canvas.dataset['wanted'] = key;
    if (canvas.dataset['drawn'] === key) return;
    const bitmap = this.kept.get(key);
    if (bitmap && this.paintBitmap(canvas, bitmap, box, key)) return;
    this.queue.push({ canvas, document, page, box, key });
    void this.drain();
  }

  /** Asks for every tile canvas inside `surface` (marked with data-page). */
  requestAll(
    surface: HTMLElement,
    document: PDFDocumentProxy,
    box: { width: number; height: number },
    revision: number
  ): void {
    this.prune();
    for (const canvas of surface.querySelectorAll<HTMLCanvasElement>('canvas[data-page]')) {
      this.request(canvas, document, Number(canvas.dataset['page']), box, revision);
    }
  }

  /** Drops the jobs that wait for pages no longer shown. */
  private prune(): void {
    for (let i = this.queue.length - 1; i >= 0; i--) {
      if (!this.queue[i].canvas.isConnected) this.queue.splice(i, 1);
    }
  }

  forget(): void {
    this.queue.length = 0;
    for (const bitmap of this.kept.values()) bitmap.close();
    this.kept.clear();
  }

  destroy(): void {
    this.stopped = true;
    this.forget();
  }

  private async drain(): Promise<void> {
    if (this.running) return;
    this.running = true;
    try {
      while (!this.stopped) {
        const job = this.queue.pop();
        if (!job) break;
        if (!job.canvas.isConnected || job.canvas.dataset['drawn'] === job.key) continue;
        if (job.canvas.dataset['wanted'] !== job.key) continue;
        await this.draw(job);
      }
    } finally {
      this.running = false;
    }
  }

  private async draw(job: Job): Promise<void> {
    try {
      const page = await job.document.getPage(job.page + 1);
      try {
        const base = page.getViewport({ scale: 1 });
        const scale = Math.min(job.box.width / base.width, job.box.height / base.height);
        const viewport = page.getViewport({ scale });
        const ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
        const canvas = job.canvas;
        canvas.width = Math.max(1, Math.ceil(viewport.width * ratio));
        canvas.height = Math.max(1, Math.ceil(viewport.height * ratio));
        canvas.style.width = `${Math.floor(viewport.width)}px`;
        canvas.style.height = `${Math.floor(viewport.height)}px`;
        await page.render({
          canvas,
          viewport,
          transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined,
        }).promise;
        canvas.dataset['drawn'] = job.key;
        await this.keep(job.key, canvas);
      } finally {
        page.cleanup();
      }
    } catch {
      // A page that cannot be drawn stays blank and is asked for again when its tile returns.
    }
  }

  private async keep(key: string, canvas: HTMLCanvasElement): Promise<void> {
    if (typeof createImageBitmap !== 'function' || this.stopped) return;
    const bitmap = await createImageBitmap(canvas).catch(() => null);
    if (!bitmap) return;
    this.kept.get(key)?.close();
    this.kept.delete(key);
    this.kept.set(key, bitmap);
    while (this.kept.size > CACHE_LIMIT) {
      const oldest = this.kept.keys().next().value as string;
      this.kept.get(oldest)?.close();
      this.kept.delete(oldest);
    }
  }

  private paintBitmap(
    canvas: HTMLCanvasElement,
    bitmap: ImageBitmap,
    box: { width: number; height: number },
    key: string
  ): boolean {
    const context = canvas.getContext('2d');
    if (!context) return false;
    canvas.width = bitmap.width;
    canvas.height = bitmap.height;
    const ratio = Math.min(MAX_PIXEL_RATIO, window.devicePixelRatio || 1);
    canvas.style.width = `${Math.min(Math.floor(box.width), Math.floor(bitmap.width / ratio))}px`;
    canvas.style.height = `${Math.min(Math.floor(box.height), Math.floor(bitmap.height / ratio))}px`;
    context.drawImage(bitmap, 0, 0);
    canvas.dataset['drawn'] = key;
    return true;
  }
}
