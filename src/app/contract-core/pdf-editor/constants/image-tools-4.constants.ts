import { InjectionToken } from '@angular/core';
import { buildPdfjsGetDocumentBase } from '../../../core/helpers/pdfjs-document-params';
import { loadPdfjs } from '../../../core/helpers/pdfjs-loader';
import { canvasBytes, releaseCanvas } from '../features/image-tools/canvas-blob.util';
import { ImageExportFormat } from '../enums/image-tools-image-export-format.enum';
import type { PageRaster, PageRasterizer, PageRasterRequest, PageRasterSession } from '../types/image-tools.types';

/** Draws pages with pdf.js, onto a canvas that is emptied after each one so memory stays flat. */
export const PDFJS_PAGE_RASTERIZER: PageRasterizer = {
  async open(bytes: Uint8Array): Promise<PageRasterSession> {
    const pdfjs = await loadPdfjs();
    // pdf.js takes ownership of the buffer it is given, so it gets its own copy.
    const task = pdfjs.getDocument({ ...buildPdfjsGetDocumentBase(false), data: bytes.slice() });
    const document = await task.promise;
    return {
      pageCount: document.numPages,
      async pageSize(pageIndex: number) {
        const page = await document.getPage(pageIndex + 1);
        const view = page.getViewport({ scale: 1 });
        page.cleanup();
        return { width: view.width, height: view.height };
      },
      async render(pageIndex: number, request: PageRasterRequest): Promise<PageRaster> {
        const page = await document.getPage(pageIndex + 1);
        const viewport = page.getViewport({ scale: request.scale });
        const canvas = window.document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        try {
          const context = canvas.getContext('2d');
          if (!context) throw new Error('No canvas context');
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvas, viewport }).promise;
          const png = request.format === ImageExportFormat.Png;
          const encoded = await canvasBytes(
            canvas,
            png ? 'image/png' : 'image/jpeg',
            png ? undefined : request.quality
          );
          if (!encoded) throw new Error('The page could not be encoded');
          return { bytes: encoded, width: canvas.width, height: canvas.height };
        } finally {
          page.cleanup();
          releaseCanvas(canvas);
        }
      },
      close() {
        void task.destroy();
      },
    };
  },
};

export const PAGE_RASTERIZER = new InjectionToken<PageRasterizer>('PAGE_RASTERIZER', {
  providedIn: 'root',
  factory: () => PDFJS_PAGE_RASTERIZER,
});
