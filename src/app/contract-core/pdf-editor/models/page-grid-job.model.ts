import type { PDFDocumentProxy } from 'pdfjs-dist';

export interface Job {
  readonly canvas: HTMLCanvasElement;
  readonly document: PDFDocumentProxy;
  readonly page: number;
  readonly box: { readonly width: number; readonly height: number };
  readonly key: string;
}
