import { PdfRef } from '../objects';

export interface StreamItem {
  readonly bytes: Uint8Array;
  readonly ref?: PdfRef;
}
