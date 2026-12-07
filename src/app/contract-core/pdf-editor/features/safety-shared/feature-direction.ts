import { computed, inject, signal, type Signal } from '@angular/core';
import { toSignal } from '@angular/core/rxjs-interop';
import { TranslateService } from '@ngx-translate/core';
import { map } from 'rxjs';

const RTL_LANGUAGES: ReadonlySet<string> = new Set(['ar', 'he', 'fa', 'ur']);

/**
 * The language the app marked on the body (`lang-ar`, `lang-en`). The app keeps ngx-translate's
 * current language code at `en` while it shows Arabic texts, so the body mark is the reliable one.
 */
export function pageLanguage(): string | null {
  if (typeof document === 'undefined') return null;
  const mark = [...document.body.classList].find(name => /^lang-[a-z]{2}$/i.test(name));
  return mark ? mark.slice(5).toLowerCase() : null;
}

/** The language in use, following every switch. Call in an injection context. */
export function injectLanguage(): Signal<string> {
  const marked = pageLanguage();
  if (marked) return signal(marked).asReadonly();
  const translate = inject(TranslateService);
  const current = translate.getCurrentLang() ?? translate.getFallbackLang() ?? 'en';
  return toSignal(translate.onLangChange.pipe(map(event => event.lang)), { initialValue: current });
}

/** Whether the language in use reads right to left. Call in an injection context. */
export function injectIsRtl(): Signal<boolean> {
  const language = injectLanguage();
  return computed(() => RTL_LANGUAGES.has(language().slice(0, 2).toLowerCase()));
}
