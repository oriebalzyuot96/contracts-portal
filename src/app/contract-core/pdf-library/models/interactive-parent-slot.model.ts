import { PdfDict, PdfRef } from '../objects';

export interface ParentSlot {
  parent: PdfDict | undefined;
  parentRef: PdfRef | undefined;
  partial: string;
}
