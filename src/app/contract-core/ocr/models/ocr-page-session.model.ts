import type { OcrImage } from './ocr-image.model';

/** Pages of a PDF drawn as pixels for the reader, one at a time. */
export interface OcrPageSession {
  readonly pageCount: number;
  render(pageIndex: number): Promise<OcrImage>;
  close(): void;
}
