import { Injectable } from '@angular/core';
import { TextDirection } from '../core/enums/text-direction.enum';
import { I18nService } from '../core/services/i18n/i18n.service';

/**
 * The editor's texts and direction as the app around it shows them. The app marks its language on
 * the body (`lang-ar`, `lang-en`), which can differ from ngx-translate's current language code; the
 * editor follows the body, so an Arabic page gets a right-to-left editor.
 */
@Injectable()
export class ContractI18nService extends I18nService {
  override readonly locale = pageLanguage() ?? super.dateLocale;
  override readonly dir = this.locale === 'ar' ? TextDirection.Rtl : TextDirection.Ltr;
}

/** The language the app marked on the body, or null outside a browser or when none is marked. */
export function pageLanguage(): string | null {
  if (typeof document === 'undefined') return null;
  const mark = [...document.body.classList].find((c) => /^lang-[a-z]{2}$/i.test(c));
  return mark ? mark.slice(5).toLowerCase() : null;
}
