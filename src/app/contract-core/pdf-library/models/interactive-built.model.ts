import { PdfDict, PdfRef } from '../objects';

export interface Built {
  ref: PdfRef;
  dict: PdfDict;
  /** Descendants shown when this item is open. */
  visible: number;
}
