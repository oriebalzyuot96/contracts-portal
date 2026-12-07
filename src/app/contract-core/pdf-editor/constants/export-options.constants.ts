import { InjectionToken } from '@angular/core';
import type { ExportBackgroundRunner } from '../types/export-options.types';

export const PDF_EXPORT_BACKGROUND_RUNNER = new InjectionToken<ExportBackgroundRunner | null>(
  'PDF_EXPORT_BACKGROUND_RUNNER',
  { providedIn: 'root', factory: () => null }
);
