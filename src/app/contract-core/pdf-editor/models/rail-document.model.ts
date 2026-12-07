import type { PDFDocumentProxy } from 'pdfjs-dist';

/** A file in the documents rail; `proxy` stays null until its card is opened. */
export interface RailDocument {
  name?: string;
  numPages: number;
  needsSignature?: boolean;
  proxy: PDFDocumentProxy | null;
}
