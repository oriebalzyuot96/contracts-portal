import { inject } from '@angular/core';
import { PdfEditorContext } from '../../services/context/pdf-context.service';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { PdfFieldStore } from '../../services/field-store/pdf-field-store.service';
import { rectOf } from '../../pdf-geometry';
import type { PageEditPort } from '../../models/page-cleanup-page-edit-port.model';

/** The page cleanup dialogs' view of the editor, built over its engine, context and fields. Call in an injection context. */
export function createPageEditPort(): PageEditPort {
  const engine = inject(PdfEngine);
  const context = inject(PdfEditorContext);
  const store = inject(PdfFieldStore);
  return {
    documentRevision: engine.documentRevision,
    applyEdit: edit => context.editPages(edit, true),
    fields: () => store.fields().map(field => ({ page: field.page, ...rectOf(field) })),
    renderPage: async (pageIndex, width) => {
      const document = engine.shownDocument();
      if (!document || pageIndex < 0 || pageIndex >= document.numPages) return null;
      try {
        const page = await document.getPage(pageIndex + 1);
        const scale = width / page.getViewport({ scale: 1 }).width;
        const viewport = page.getViewport({ scale });
        const canvas = globalThis.document.createElement('canvas');
        canvas.width = Math.max(1, Math.ceil(viewport.width));
        canvas.height = Math.max(1, Math.ceil(viewport.height));
        await page.render({ canvas, viewport }).promise;
        return canvas;
      } catch {
        return null;
      }
    },
  };
}
