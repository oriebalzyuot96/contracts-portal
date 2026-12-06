import { inject, Pipe, PipeTransform } from '@angular/core';
import { TranslationKey } from './en';
import { I18nService, TranslationParams } from './i18n.service';

/** Impure on purpose: it reads the language signal, and the lookup is a single map read. */
@Pipe({ name: 't', pure: false })
export class TranslatePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(key: TranslationKey, params?: TranslationParams): string {
    return this.i18n.t(key, params);
  }
}

@Pipe({ name: 'appDate', pure: false })
export class AppDatePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(iso: string | undefined, withTime = false): string {
    return this.i18n.date(iso, withTime);
  }
}

@Pipe({ name: 'relative', pure: false })
export class RelativeTimePipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(iso: string | undefined): string {
    return this.i18n.relative(iso);
  }
}

@Pipe({ name: 'money', pure: false })
export class MoneyPipe implements PipeTransform {
  private readonly i18n = inject(I18nService);

  transform(amount: number): string {
    return this.i18n.money(amount);
  }
}
