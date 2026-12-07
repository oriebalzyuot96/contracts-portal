import { InjectionToken } from '@angular/core';
import { buildPdfjsGetDocumentBase } from '../../../core/helpers/pdfjs-document-params';
import { loadPdfjs } from '../../../core/helpers/pdfjs-loader';
import { PAGE_MAX_SIDE, PAGE_SCALE } from '../constants/ocr-pdf-pages.constants';
import type { OcrPageSource } from '../models/ocr-page-source.model';

/** Draws pages with pdf.js and reads their pixels back; the canvas is emptied after every page. */
export const PDFJS_OCR_PAGE_SOURCE: OcrPageSource = {
  async open(bytes) {
    const pdfjs = await loadPdfjs();
    const task = pdfjs.getDocument({ ...buildPdfjsGetDocumentBase(false), data: bytes.slice() });
    const document = await task.promise;
    return {
      pageCount: document.numPages,
      async render(pageIndex) {
        const page = await document.getPage(pageIndex + 1);
        const natural = page.getViewport({ scale: 1 });
        const scale = Math.min(PAGE_SCALE, PAGE_MAX_SIDE / Math.max(natural.width, natural.height));
        const viewport = page.getViewport({ scale });
        const canvas = window.document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(viewport.width));
        canvas.height = Math.max(1, Math.round(viewport.height));
        try {
          const context = canvas.getContext('2d', { willReadFrequently: true });
          if (!context) throw new Error('No canvas context');
          context.fillStyle = '#ffffff';
          context.fillRect(0, 0, canvas.width, canvas.height);
          await page.render({ canvas, viewport }).promise;
          const pixels = context.getImageData(0, 0, canvas.width, canvas.height);
          return { width: canvas.width, height: canvas.height, data: pixels.data };
        } finally {
          page.cleanup();
          canvas.width = 0;
          canvas.height = 0;
        }
      },
      close() {
        void task.destroy();
      },
    };
  },
};

export const OCR_PAGE_SOURCE = new InjectionToken<OcrPageSource>('OCR_PAGE_SOURCE', {
  providedIn: 'root',
  factory: () => PDFJS_OCR_PAGE_SOURCE,
});
