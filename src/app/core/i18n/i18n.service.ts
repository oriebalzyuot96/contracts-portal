import { computed, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import { AppearanceStorageKey, parseEnum } from '../appearance/appearance.enums';
import { safeStorage } from '../appearance/safe-storage';
import { AR } from './ar';
import { EN, TranslationKey } from './en';
import { Direction, Language } from './i18n.enums';

export type TranslationParams = Readonly<Record<string, string | number>>;

@Injectable({ providedIn: 'root' })
export class I18nService {
  private readonly document = inject(DOCUMENT);
  readonly lang = signal(parseEnum(Language, safeStorage.read(AppearanceStorageKey.Language), Language.En));
  readonly dir = computed(() => (this.lang() === Language.Ar ? Direction.Rtl : Direction.Ltr));
  private readonly dict = computed(() => (this.lang() === Language.Ar ? AR : EN));
  private readonly locale = computed(() => (this.lang() === Language.Ar ? 'ar-SA-u-ca-gregory-nu-latn' : 'en-GB'));

  constructor() {
    effect(() => {
      const root = this.document.documentElement;
      root.lang = this.lang();
      root.dir = this.dir();
      safeStorage.write(AppearanceStorageKey.Language, this.lang());
    });
  }

  toggle(): void {
    this.lang.update(l => (l === Language.Ar ? Language.En : Language.Ar));
  }

  t(key: TranslationKey, params?: TranslationParams): string {
    let text: string = this.dict()[key] ?? EN[key] ?? key;
    if (params) {
      for (const [name, value] of Object.entries(params)) text = text.replaceAll(`{${name}}`, String(value));
    }
    return text;
  }

  date(iso: string | undefined, withTime = false): string {
    if (!iso) return '—';
    const d = new Date(iso);
    if (Number.isNaN(d.getTime())) return '—';
    return new Intl.DateTimeFormat(this.locale(), {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      ...(withTime ? { hour: '2-digit', minute: '2-digit' } : {}),
    }).format(d);
  }

  relative(iso: string | undefined): string {
    if (!iso) return '—';
    const diff = new Date(iso).getTime() - Date.now();
    const days = Math.round(diff / 86_400_000);
    const rtf = new Intl.RelativeTimeFormat(this.locale(), { numeric: 'auto' });
    if (Math.abs(days) >= 1) return rtf.format(days, 'day');
    const hours = Math.round(diff / 3_600_000);
    if (Math.abs(hours) >= 1) return rtf.format(hours, 'hour');
    return rtf.format(Math.round(diff / 60_000), 'minute');
  }

  money(amount: number): string {
    return new Intl.NumberFormat(this.locale(), { style: 'currency', currency: 'SAR', maximumFractionDigits: 0 }).format(amount);
  }

  number(n: number): string {
    return new Intl.NumberFormat(this.locale()).format(n);
  }
}
