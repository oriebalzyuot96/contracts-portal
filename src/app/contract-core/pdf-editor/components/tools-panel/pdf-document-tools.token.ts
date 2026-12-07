import { InjectionToken } from '@angular/core';
import { extractPages, readOutline, saveFile } from '../../pdf-tools';

/** The document operations behind the tools panel's bookmarks and extract tabs. */
export interface PdfDocumentTools {
  readonly readOutline: typeof readOutline;
  readonly extractPages: typeof extractPages;
  readonly saveFile: typeof saveFile;
}

export const PDF_DOCUMENT_TOOLS = new InjectionToken<PdfDocumentTools>('PDF_DOCUMENT_TOOLS', {
  providedIn: 'root',
  factory: () => ({ readOutline, extractPages, saveFile }),
});
