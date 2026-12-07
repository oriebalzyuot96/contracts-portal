import { DOCUMENT, effect, inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { I18nService } from '../../../core/i18n/i18n.service';
import { LanguageCodeEnum } from '../../types/enums/language-code.enum';

export type LanguageType = 'en' | 'ar';

/** The editors' view of the portal language, kept in step with `I18nService`. */
@Injectable({ providedIn: 'root' })
export class LanguageService {
  private readonly i18n = inject(I18nService);
  private readonly translate = inject(TranslateService);
  private readonly document = inject(DOCUMENT);

  get currentLanguage(): LanguageType {
    return this.i18n.lang() === 'ar' ? LanguageCodeEnum.Arabic : LanguageCodeEnum.English;
  }

  constructor() {
    effect(() => {
      const lang = this.i18n.lang();
      void this.translate.use(lang);
      // The editors' global menu styles key off body.lang-ar / body.lang-en.
      const body = this.document.body.classList;
      body.toggle('lang-ar', lang === 'ar');
      body.toggle('lang-en', lang !== 'ar');
    });
  }
}
