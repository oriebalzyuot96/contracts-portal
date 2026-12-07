import type { OcrLine } from './ocr-line.model';

/** A header or footer line found on several pages, with the pages it was seen on. */
export interface OcrRunningLine {
  readonly kind: 'header' | 'footer';
  readonly text: string;
  readonly pages: readonly number[];
  readonly lines: readonly OcrLine[];
}
