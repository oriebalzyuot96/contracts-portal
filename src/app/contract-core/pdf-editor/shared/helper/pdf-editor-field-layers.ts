import { PDF_MAX_LIVE_PAGES, PDF_MAX_LIVE_PAGES_SMALL } from '../../../shared/doc-scale.constants';

export type PdfFieldLayerMount = (page: number, element: HTMLElement) => void;
export type PdfFieldLayerUnmount = (page: number) => void;

/**
 * Keeps field layers mounted only near visible pdf.js pages; unmounts layers farther than the soft cap.
 * Extracted from pdf-editor so viewport policy stays testable and shared with doc-scale constants.
 */
export function syncPdfFieldLayers(options: {
  readonly visiblePages: readonly number[];
  readonly pagesCount: number;
  readonly smallScreen: boolean;
  readonly hasLayer: (page: number) => boolean;
  readonly pageElement: (page: number) => HTMLElement | null;
  readonly mount: PdfFieldLayerMount;
  readonly unmount: PdfFieldLayerUnmount;
  readonly mountedPages: Iterable<number>;
}): void {
  const visible = options.visiblePages;
  if (!visible.length) return;
  const count = options.pagesCount;
  for (const page of visible) {
    for (let near = Math.max(0, page - 1); near <= Math.min(count - 1, page + 1); near++) {
      if (options.hasLayer(near)) continue;
      const div = options.pageElement(near);
      if (div) options.mount(near, div);
    }
  }
  const far = options.smallScreen ? PDF_MAX_LIVE_PAGES_SMALL : PDF_MAX_LIVE_PAGES;
  for (const page of options.mountedPages) {
    if (Math.min(...visible.map(v => Math.abs(v - page))) > far) {
      options.unmount(page);
    }
  }
}