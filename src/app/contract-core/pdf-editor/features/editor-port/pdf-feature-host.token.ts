import { InjectionToken } from '@angular/core';
import type { PdfFeatureHost } from '../../types/pdf-feature-host.types';

export const PDF_FEATURE_HOST = new InjectionToken<PdfFeatureHost>('PDF_FEATURE_HOST');
