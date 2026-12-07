import type { PDFDocumentProxy } from 'pdfjs-dist';
import type { RailFile } from './models/rail-file.model';
import type { RailDocument } from './models/rail-document.model';

/** A card not opened yet shows the page count the row already carries, if any. */
export function collapsedRailDocument(file: RailFile): RailDocument {
  const pages = Number(file.numberOfPages);
  return {
    name: file.name,
    numPages: Number.isInteger(pages) && pages > 0 ? pages : 0,
    needsSignature: !!file.needsSignature,
    proxy: null,
  };
}

export function openedRailDocument(file: RailFile, proxy: PDFDocumentProxy): RailDocument {
  return {
    name: file.name,
    numPages: proxy.numPages,
    needsSignature: !!file.needsSignature,
    proxy,
  };
}

/** The same list with the document at `index` replaced; the list is returned as is otherwise. */
export function withRailDocument(
  documents: (RailDocument | null)[],
  index: number,
  document: RailDocument
): (RailDocument | null)[] {
  if (index < 0 || index >= documents.length || documents[index]?.proxy === document.proxy) {
    return documents;
  }
  return documents.map((current, i) => (i === index ? document : current));
}
