import { PdfRef, type PdfResolver } from '../objects';

/** What the parser needs from the document: references and the stream lengths they point at. */
export interface ParserHost extends PdfResolver {
  ref(objectNumber: number, generation: number): PdfRef;
}
