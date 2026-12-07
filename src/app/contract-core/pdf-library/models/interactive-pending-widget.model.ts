import { PdfDict, PdfRef } from '../objects';

export interface PendingWidget {
  ref: PdfRef | undefined;
  dict: PdfDict;
}
