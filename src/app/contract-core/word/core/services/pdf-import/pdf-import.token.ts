import { InjectionToken } from '@angular/core';
import type { WordConvertProgress } from '../../../../pdf-to-word/types/word-convert-progress.types';

/** Turns PDF bytes into .docx bytes; the converter loads on first use. Specs provide a stand-in. */
export type PdfToDocx = (bytes: Uint8Array, onProgress?: WordConvertProgress) => Promise<Uint8Array>;

export const PDF_TO_DOCX = new InjectionToken<PdfToDocx>('PDF_TO_DOCX', {
  providedIn: 'root',
  factory: () => async (bytes, onProgress) =>
    (await import('../../../../pdf-to-word')).pdfToWordDocx(bytes, undefined, onProgress),
});
