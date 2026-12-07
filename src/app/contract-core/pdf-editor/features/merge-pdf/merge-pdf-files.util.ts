import type { MergePdfFile } from '../../types/merge-pdf.types';

/**
 * One PDF of the files' pages, in list order, made in the PDF worker so the editor does not stall
 * and no page is drawn. A single file is used as it is.
 */
export async function combineFiles(files: readonly MergePdfFile[]): Promise<Uint8Array> {
  const sources = files.flatMap(file => (file.bytes ? [file.bytes] : []));
  if (sources.length === 1) return sources[0].slice();
  const { sharedPdfWorker } = await import('@contract-core/pdf-library');
  return sharedPdfWorker().merge(sources.map(bytes => ({ bytes: bytes.slice() })));
}
