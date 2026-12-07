import {
  BACKGROUND_SAVE_BYTE_THRESHOLD,
  BACKGROUND_SAVE_PAGE_THRESHOLD,
} from './constants/background-save-thresholds';

export function shouldOptimizeSavedPdf(bytes: Uint8Array, pages: number): boolean {
  return bytes.length >= BACKGROUND_SAVE_BYTE_THRESHOLD || pages >= BACKGROUND_SAVE_PAGE_THRESHOLD;
}

/** Runs compact save in the PDF worker when the file is large enough to block the UI. */
export async function optimizeSavedPdfIfLarge(bytes: Uint8Array, pages: number): Promise<Uint8Array> {
  if (!shouldOptimizeSavedPdf(bytes, pages)) return bytes;
  const { PdfOperationKind, PdfOperationResultKind, PdfWorkerClient } = await import(
    '@contract-core/pdf-library'
  );
  const client =
    typeof Worker !== 'undefined' ? new PdfWorkerClient() : new PdfWorkerClient(null);
  try {
    const result = await client.run({ op: PdfOperationKind.Optimize, bytes: bytes.slice() });
    if (result.kind === PdfOperationResultKind.Bytes) return result.bytes;
    return bytes;
  } catch {
    return bytes;
  } finally {
    client.terminate();
  }
}