import { PdfArray, PdfDict, PdfRef } from '../objects';

export interface OpenElement {
  ref: PdfRef;
  dict: PdfDict;
  kids: PdfArray;
}
