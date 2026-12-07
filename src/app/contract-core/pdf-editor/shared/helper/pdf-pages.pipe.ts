import { Pipe, PipeTransform, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { pluralKey } from '../../features/accessibility-check/a11y-plural.util';
import { PAGES_COUNT_PREFIX } from '../../constants/helper.constants';
/** A number of pages as a phrase in the right plural form of the current language. */
@Pipe({ name: 'pdfPages', pure: false })
export class PdfPagesPipe implements PipeTransform {
  private readonly translate = inject(TranslateService);

  transform(count: number): string {
    const lang = this.translate.currentLang || this.translate.defaultLang || 'en';
    return String(this.translate.instant(pluralKey(PAGES_COUNT_PREFIX, count, lang), { n: count }));
  }
}
