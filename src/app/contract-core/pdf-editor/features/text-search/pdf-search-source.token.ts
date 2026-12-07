import { InjectionToken } from '@angular/core';
import type { PdfSearchSource } from '../../types/text-search.types';

/**
 * The search behind the editor's search bar. Without a provider the bar keeps using the viewer's
 * own search; with the library-backed service provided here it searches the extracted text.
 */
export const PDF_SEARCH_SOURCE = new InjectionToken<PdfSearchSource>('PDF_SEARCH_SOURCE');
