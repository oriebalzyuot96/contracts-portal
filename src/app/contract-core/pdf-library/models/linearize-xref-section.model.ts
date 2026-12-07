import { PdfDict } from '../objects';

export interface XrefSection {
  offsets: Map<number, number>;
  trailer: PdfDict;
}
