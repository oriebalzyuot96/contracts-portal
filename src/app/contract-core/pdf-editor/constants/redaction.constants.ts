import { InjectionToken } from '@angular/core';
import { applyRedactions, picturesRemovedWhole, previewRedactions } from '../features/redaction/redaction-engine';
import type { RedactionEngine, RedactionHost } from '../types/redaction.types';

/** The editor the redaction flow works on; provided where the editor provides this service. */
export const PDF_REDACTION_HOST = new InjectionToken<RedactionHost>('PDF_REDACTION_HOST');

/** The functions that rewrite and re-read the file; the in-house PDF library by default. */
export const PDF_REDACTION_ENGINE = new InjectionToken<RedactionEngine>('PDF_REDACTION_ENGINE', {
  factory: () => ({
    apply: applyRedactions,
    preview: previewRedactions,
    wholePictures: picturesRemovedWhole,
  }),
});
