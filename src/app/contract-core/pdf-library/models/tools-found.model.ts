import { PdfRef, PdfStream } from '../objects';

export interface Found {
  readonly ref: PdfRef;
  readonly stream: PdfStream;
}
