import { InjectionToken } from '@angular/core';
import { buildPdfjsGetDocumentBase } from '../../../../core/helpers/pdfjs-document-params';
import { loadPdfjs } from '../../../../core/helpers/pdfjs-loader';
import type { PdfjsLoadingTask, PdfjsRenderTask } from '../../types/compare-versions-compare-page-renderer.types';
import type { ComparePageRenderer } from '../../types/compare-versions.types';

const MAX_PIXEL_RATIO = 2;

/** Draws compared pages with pdf.js; one parsed document is kept per file until it is released. */
export class PdfjsComparePageRenderer implements ComparePageRenderer {
  private readonly documents = new Map<Uint8Array, PdfjsLoadingTask>();
  private readonly drawing = new WeakMap<HTMLCanvasElement, PdfjsRenderTask>();

  async render(
    bytes: Uint8Array,
    pageIndex: number,
    canvas: HTMLCanvasElement,
    width: number
  ): Promise<void> {
    this.drawing.get(canvas)?.cancel();
    const document = await (await this.open(bytes)).promise;
    const page = await document.getPage(pageIndex + 1);
    const base = page.getViewport({ scale: 1 });
    const ratio = Math.min(
      canvas.ownerDocument.defaultView?.devicePixelRatio ?? 1,
      MAX_PIXEL_RATIO
    );
    const viewport = page.getViewport({ scale: (width * ratio) / base.width });
    canvas.width = Math.round(viewport.width);
    canvas.height = Math.round(viewport.height);
    const task = page.render({ canvas, viewport });
    this.drawing.set(canvas, task);
    await task.promise;
  }

  release(bytes: Uint8Array): void {
    const task = this.documents.get(bytes);
    this.documents.delete(bytes);
    void task?.destroy();
  }

  private async open(bytes: Uint8Array): Promise<PdfjsLoadingTask> {
    let task = this.documents.get(bytes);
    if (!task) {
      const pdfjs = await loadPdfjs();
      // pdf.js takes ownership of the buffer it is given, so it gets its own copy.
      task = pdfjs.getDocument({ ...buildPdfjsGetDocumentBase(false), data: bytes.slice() });
      this.documents.set(bytes, task);
    }
    return task;
  }
}

export const PDF_COMPARE_PAGE_RENDERER = new InjectionToken<ComparePageRenderer>(
  'PDF_COMPARE_PAGE_RENDERER',
  { providedIn: 'root', factory: () => new PdfjsComparePageRenderer() }
);
