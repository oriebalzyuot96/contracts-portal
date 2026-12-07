import { inject, Injectable } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { TextDirection } from '../../enums/text-direction.enum';
import { TranslationParams } from './types/i18n.types';

const RTL_LANGUAGES = ['ar'];

/**
 * Editor texts through the host's ngx-translate. The host owns the language: switching it reloads
 * the page, so the language read here holds for the editor's lifetime.
 */
@Injectable()
export class I18nService {
  private readonly translate = inject(TranslateService);
  readonly locale = this.translate.getCurrentLang() || this.translate.getFallbackLang() || 'ar';
  readonly dir = RTL_LANGUAGES.includes(this.locale) ? TextDirection.Rtl : TextDirection.Ltr;

  t(key: string, params?: TranslationParams): string {
    return this.translate.instant(key, params);
  }

  /** Locale tag for dates and numbers. */
  get dateLocale(): string {
    return this.locale;
  }
}
