import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { PdfDocumentsOptions } from './models/documents-pdf-documents-options.model';
/** One loaded document per source, shared by the viewer and the rail, released once unused. */
export class PdfDocuments {
  private readonly loading = new Map<string, Promise<PDFDocumentProxy>>();
  private readonly loaded = new Map<string, PDFDocumentProxy>();

  constructor(private readonly options: PdfDocumentsOptions) {}

  open(source: string): Promise<PDFDocumentProxy> {
    const existing = this.loading.get(source);
    if (existing) return existing;
    const loading: Promise<PDFDocumentProxy> = this.options.load(source).then(
      document => {
        if (this.loading.get(source) === loading) {
          this.loaded.set(source, document);
          return document;
        }
        this.options.release(document);
        return this.open(source);
      },
      error => {
        if (this.loading.get(source) === loading) this.loading.delete(source);
        throw error;
      }
    );
    this.loading.set(source, loading);
    return loading;
  }

  /** Whether `source` is loaded or loading here. */
  has(source: string): boolean {
    return this.loading.has(source);
  }

  /** The source `document` was opened from here, or null when it was not opened here. */
  sourceOf(document: PDFDocumentProxy): string | null {
    for (const [source, loaded] of this.loaded) if (loaded === document) return source;
    return null;
  }

  /** Releases every document whose source is not kept, except one still on screen. */
  releaseExcept(keep: Iterable<string>): void {
    const kept = new Set(keep);
    for (const source of [...this.loading.keys()]) {
      if (kept.has(source)) continue;
      const document = this.loaded.get(source);
      if (document && this.options.isInUse(document)) continue;
      this.loading.delete(source);
      this.loaded.delete(source);
      if (document) this.options.release(document);
    }
  }
}
