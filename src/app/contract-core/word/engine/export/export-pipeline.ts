import type { LayoutResult } from '../layout';
import type { ExportPage } from '../pdf-text-export/pdf-text-export.types';

export type ExportPrepareProgress = (
  phase: 'layout' | 'paint',
  done: number,
  total: number
) => void;

/** Minimal view surface for PDF export (keeps file-actions off layout internals). */
export interface ExportableView {
  readonly root: HTMLElement | null;
  exportDocumentAsync(
    onProgress?: ExportPrepareProgress
  ): Promise<{
    layout: LayoutResult;
    pages: ExportPage[];
  }>;
}

export async function prepareWordPdfExport(
  view: ExportableView,
  onProgress?: ExportPrepareProgress
): Promise<{ layout: LayoutResult; pages: ExportPage[] }> {
  return view.exportDocumentAsync(onProgress);
}

export function exportFrameFromRoot(root: HTMLElement | null): { className: string; style: string } {
  return {
    className: root?.className ?? 'wce-root',
    style: root?.getAttribute('style') ?? '',
  };
}

/**
 * Optional server-side Word→PDF (Gotenberg, internal convert). v1: client-only; env holds URL for later phases.
 */
export interface PdfExportServerHook {
  readonly serverUrl: string | null;
}

export const CLIENT_ONLY_PDF_EXPORT: PdfExportServerHook = { serverUrl: null };