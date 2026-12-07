import { DestroyRef, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import { AppearanceStorageKey, parseEnum, ThemeMode, ThemePreference } from './appearance.enums';
import { appearanceStorage } from './appearance-storage';
import { APPEARANCE_FEATURES } from './appearance-features';
import {
  runViewTransition,
  trackViewTransitionOrigin,
  ViewTransitionKind,
} from './view-transition.util';

/**
 * Light or dark for the whole app, written to `data-theme` (and Bootstrap's `data-bs-theme`) on
 * <html>. Follows the device's setting (web or mobile) until the person picks one, then remembers
 * it. With the theme switched off in the environment, every page stays light.
 */
@Injectable({ providedIn: 'root' })
export class AppThemeService {
  private readonly document = inject(DOCUMENT);
  readonly enabled = inject(APPEARANCE_FEATURES).theme;
  private readonly system =
    this.document.defaultView?.matchMedia?.('(prefers-color-scheme: dark)') ?? null;
  readonly preference = signal(
    parseEnum(
      ThemePreference,
      appearanceStorage.read(AppearanceStorageKey.Theme),
      ThemePreference.System
    )
  );
  readonly mode = signal(this.resolve(this.preference()));

  constructor() {
    this.write(this.mode());
    this.writeMix(this.preference());
    const onSystem = () => {
      if (this.preference() === ThemePreference.System) {
        this.show(this.resolve(ThemePreference.System));
      }
    };
    this.system?.addEventListener?.('change', onSystem);
    const stopOrigin = trackViewTransitionOrigin(this.document);
    inject(DestroyRef).onDestroy(() => {
      this.system?.removeEventListener?.('change', onSystem);
      stopOrigin();
    });
  }

  toggle(): void {
    this.setPreference(
      this.mode() === ThemeMode.Dark ? ThemePreference.Light : ThemePreference.Dark
    );
  }

  setPreference(preference: ThemePreference): void {
    this.preference.set(preference);
    appearanceStorage.write(
      AppearanceStorageKey.Theme,
      preference === ThemePreference.System ? null : preference
    );
    this.writeMix(preference);
    this.show(this.resolve(preference));
  }

  /** Mixed is light underneath; `data-theme-mix` tells the screens that support it to darken their frame. */
  private writeMix(preference: ThemePreference): void {
    const root = this.document.documentElement;
    if (this.enabled && preference === ThemePreference.Mixed) root.dataset['themeMix'] = 'on';
    else delete root.dataset['themeMix'];
  }

  private show(mode: ThemeMode): void {
    if (mode === this.mode()) return;
    runViewTransition(this.document, () => this.write(mode), ViewTransitionKind.Reveal, mode);
  }

  private write(mode: ThemeMode): void {
    this.mode.set(mode);
    const root = this.document.documentElement;
    root.dataset['theme'] = mode;
    root.dataset['bsTheme'] = mode;
  }

  private resolve(preference: ThemePreference): ThemeMode {
    if (!this.enabled) return ThemeMode.Light;
    if (preference === ThemePreference.System) {
      return this.system?.matches ? ThemeMode.Dark : ThemeMode.Light;
    }
    return preference === ThemePreference.Dark ? ThemeMode.Dark : ThemeMode.Light;
  }
}
