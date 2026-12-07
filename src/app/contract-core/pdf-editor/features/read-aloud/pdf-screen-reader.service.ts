import { DestroyRef, Injectable, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { PdfEngine } from '../../services/engine/pdf-engine.service';
import { ReadAloudLanguage, detectLanguage } from './read-aloud.util';

/**
 * Makes the shown pages readable with a screen reader: each page is a region named
 * "page 3 of 67" in the reader's language, and each page's text layer carries the language of
 * its text, so Arabic is spoken with an Arabic voice. pdf.js's own English-only page name is
 * replaced.
 */
@Injectable()
export class PdfScreenReaderService {
  private readonly engine = inject(PdfEngine);
  private readonly translate = inject(TranslateService);
  private readonly destroyRef = inject(DestroyRef);
  private started = false;

  /** Starts naming pages; calling it again only renames the pages shown now. */
  start(): void {
    if (!this.started) {
      this.started = true;
      const rendered = this.engine.textLayerRendered.subscribe(index => this.label(index));
      const language = this.translate.onLangChange.subscribe(() => this.labelAll());
      this.destroyRef.onDestroy(() => {
        rendered.unsubscribe();
        language.unsubscribe();
      });
    }
    this.labelAll();
  }

  labelAll(): void {
    for (let index = 0; index < this.engine.pagesCount(); index++) this.label(index);
  }

  private label(index: number): void {
    const page = this.engine.pageElement(index);
    if (!page) return;
    page.removeAttribute('data-l10n-id');
    page.removeAttribute('data-l10n-args');
    page.setAttribute('role', 'region');
    page.setAttribute(
      'aria-label',
      this.translate.instant('PDF_PAGE_REGION', { page: index + 1, total: this.engine.pagesCount() })
    );
    page.querySelector('.canvasWrapper')?.setAttribute('aria-hidden', 'true');
    const layer = page.querySelector<HTMLElement>('.textLayer');
    if (!layer?.textContent?.trim()) return;
    const fallback: ReadAloudLanguage = this.translate.currentLang === 'ar' ? 'ar' : 'en';
    layer.lang = detectLanguage(layer.textContent, fallback);
    layer.removeAttribute('aria-hidden');
  }
}
