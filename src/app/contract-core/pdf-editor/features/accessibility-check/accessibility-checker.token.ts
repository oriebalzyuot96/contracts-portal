import { InjectionToken } from '@angular/core';
import type { PdfAccessibilityChecker } from '../../types/accessibility-check.types';
import { LibraryAccessibilityChecker } from './library-accessibility-checker';

/** The checker the panel reads: the PDF library's, put into the panel's terms. */
export const PDF_ACCESSIBILITY_CHECKER = new InjectionToken<PdfAccessibilityChecker>(
  'PDF_ACCESSIBILITY_CHECKER',
  { providedIn: 'root', factory: () => new LibraryAccessibilityChecker() }
);
