import { computed } from '@angular/core';
import { deliverFile } from './file-delivery.util';
import type { PdfFeatureHost, PdfFeatureHostSources } from '../../types/pdf-feature-host.types';

/** The host the editor gives the PDF library features, over its engine and context. */
export function createPdfFeatureHost(sources: PdfFeatureHostSources): PdfFeatureHost {
  return {
    lang: sources.lang,
    pagesCount: sources.pagesCount,
    currentPage: sources.currentPage,
    fileName: sources.fileName,
    canEdit: computed(() => !sources.isView() && sources.pageEditsOffered()),
    keepsHistory: sources.versionHistory,
    documentRevision: sources.documentRevision,
    viewRevision: computed(
      () =>
        (sources.zoomPercent() ?? 0) * 100_000 +
        sources.pagesCount() * 10_000 +
        sources.currentPage()
    ),
    async documentBytes() {
      const bytes = await sources.shownPdfBytes();
      return bytes ? bytes.slice() : null;
    },
    pageSize: index => sources.pageSize(index),
    pageElement: index => sources.pageElement(index),
    goToPage: index => sources.goToPage(index),
    revealArea: (index, area) => sources.revealRect(index, area),
    replaceDocument: (bytes, noticeKey) => sources.replaceDocument(bytes, noticeKey),
    confirmSignatureBreak: () => sources.confirmSignatureBreak(),
    saveFile: (bytes, fileName) => deliverFile(bytes, fileName),
    fallbackPageText: index => sources.pageTextRuns(index),
  };
}
