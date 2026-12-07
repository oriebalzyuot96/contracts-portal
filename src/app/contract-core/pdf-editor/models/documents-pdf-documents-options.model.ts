import type { PDFDocumentProxy } from 'pdfjs-dist';

export interface PdfDocumentsOptions {
  load: (source: string) => Promise<PDFDocumentProxy>;
  release: (document: PDFDocumentProxy) => void;
  isInUse: (document: PDFDocumentProxy) => boolean;
}
