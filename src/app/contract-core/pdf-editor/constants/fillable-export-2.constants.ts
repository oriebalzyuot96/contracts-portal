import { HttpClient } from '@angular/common/http';
import { inject, InjectionToken } from '@angular/core';
import { firstValueFrom } from 'rxjs';
import { BUNDLED_FALLBACK_FONT_PATH } from '@contract-core/pdf-library/form-builder';
import type { EditorFieldSource, FillableFontLoader } from '../types/fillable-export.types';

/** The editor's fields; null where the editor around the export has not provided them. */
export const PDF_FILLABLE_FIELD_SOURCE = new InjectionToken<EditorFieldSource | null>(
  'PDF_FILLABLE_FIELD_SOURCE',
  { providedIn: 'root', factory: () => null }
);

/**
 * The bundled Arabic font for form values, fetched once and kept for the session (the root
 * injector holds it); a failed fetch is forgotten so the next export tries again.
 */
export const PDF_FILLABLE_FONT = new InjectionToken<FillableFontLoader>('PDF_FILLABLE_FONT', {
  providedIn: 'root',
  factory: () => {
    const http = inject(HttpClient);
    let font: Promise<Uint8Array> | null = null;
    return () =>
      (font ??= firstValueFrom(
        http.get(BUNDLED_FALLBACK_FONT_PATH, { responseType: 'arraybuffer' })
      ).then(
        buffer => new Uint8Array(buffer),
        error => {
          font = null;
          throw error;
        }
      ));
  },
});
