import { DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { AppearanceStorageKey, parseEnum, ThemeMode, ThemePreference } from './appearance.enums';
import { safeStorage } from './safe-storage';

/** Light or dark on `data-theme`. Follows the device until the person picks one. */
@Injectable({ providedIn: 'root' })
export class ThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly system = this.document.defaultView?.matchMedia?.('(prefers-color-scheme: dark)') ?? null;

  readonly preference = signal(
    parseEnum(ThemePreference, safeStorage.read(AppearanceStorageKey.Theme), ThemePreference.System),
  );
  readonly mode = signal(this.resolve(this.preference()));

  constructor() {
    this.write(this.mode());
    const onSystem = (): void => {
      if (this.preference() === ThemePreference.System) this.show(this.resolve(ThemePreference.System));
    };
    this.system?.addEventListener('change', onSystem);
    inject(DestroyRef).onDestroy(() => this.system?.removeEventListener('change', onSystem));
  }

  toggle(): void {
    this.setPreference(this.mode() === ThemeMode.Dark ? ThemePreference.Light : ThemePreference.Dark);
  }

  setPreference(preference: ThemePreference): void {
    this.preference.set(preference);
    safeStorage.write(AppearanceStorageKey.Theme, preference === ThemePreference.System ? null : preference);
    this.show(this.resolve(preference));
  }

  private show(mode: ThemeMode): void {
    if (mode === this.mode()) return;
    const doc = this.document as Document & { startViewTransition?: (cb: () => void) => unknown };
    const reduce = this.document.defaultView?.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (doc.startViewTransition && !reduce) doc.startViewTransition(() => this.write(mode));
    else this.write(mode);
  }

  private write(mode: ThemeMode): void {
    this.mode.set(mode);
    this.document.documentElement.dataset['theme'] = mode;
  }

  private resolve(preference: ThemePreference): ThemeMode {
    if (preference === ThemePreference.System) return this.system?.matches ? ThemeMode.Dark : ThemeMode.Light;
    return preference === ThemePreference.Dark ? ThemeMode.Dark : ThemeMode.Light;
  }
}
