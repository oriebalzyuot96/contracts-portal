import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { parseThemePreference, ThemeMode, ThemePreference } from '../../enums/theme.enum';
import { StorageKey } from '../../enums/storage-key.enum';
import { runThemeTransition, trackThemeOrigin } from '../../utils/theme-transition.util';
import { StorageService } from '../storage/storage.service';
import { EditorFeaturesService } from '../editor-features/editor-features.service';

/**
 * Light or dark for the editor only, written to `data-theme` on the editor's root element; the
 * host page keeps its own look. A saved choice wins over the system setting.
 */
@Injectable()
export class ThemeService {
  private readonly storage = inject(StorageService);
  private readonly features = inject(EditorFeaturesService);
  private readonly system = matchMedia('(prefers-color-scheme: dark)');
  private readonly destroyRef = inject(DestroyRef);
  private root: HTMLElement | null = null;
  private followingPage = false;
  readonly preference = signal(parseThemePreference(this.storage.readText(StorageKey.Theme)));
  readonly mode = signal(this.resolve(this.preference()));

  /** Takes the editor's root element and sets the theme on it with no animation. */
  attach(root: HTMLElement): void {
    this.root = root;
    this.write(this.mode());
    const onSystem = () => {
      if (this.followingPage) return;
      if (this.preference() === ThemePreference.System) this.show(this.resolve(ThemePreference.System));
    };
    this.system.addEventListener('change', onSystem);
    const stopOrigin = trackThemeOrigin(root);
    this.destroyRef.onDestroy(() => {
      this.system.removeEventListener('change', onSystem);
      stopOrigin();
      this.root = null;
    });
  }

  toggle(): void {
    this.setPreference(this.mode() === ThemeMode.Dark ? ThemePreference.Light : ThemePreference.Dark);
  }

  setPreference(preference: ThemePreference): void {
    this.preference.set(preference);
    this.storage.writeText(StorageKey.Theme, preference);
    this.show(this.resolve(preference));
  }

  private show(mode: ThemeMode): void {
    if (mode === this.mode()) return;
    if (this.root) runThemeTransition(this.root, () => this.write(mode), mode);
    else this.mode.set(mode);
  }

  private write(mode: ThemeMode): void {
    this.mode.set(mode);
    if (this.root) this.root.dataset['theme'] = mode;
  }

  /** Writes the theme again after the theme feature is turned on or off. */
  refresh(): void {
    if (this.followingPage) return;
    this.write(this.resolve(this.preference()));
  }

  /**
   * Embedded in the app: light or dark comes from the app (`data-theme` on <html>) and follows it
   * live, so the editor never disagrees with the rest of the page. Written without its own
   * animation, because the app already animates the whole page.
   */
  followPage(page: HTMLElement = document.documentElement): void {
    this.followingPage = true;
    const sync = (): void => this.write(page.dataset['theme'] === ThemeMode.Dark ? ThemeMode.Dark : ThemeMode.Light);
    sync();
    const observer = new MutationObserver(sync);
    observer.observe(page, { attributes: true, attributeFilter: ['data-theme'] });
    this.destroyRef.onDestroy(() => observer.disconnect());
  }

  private resolve(preference: ThemePreference): ThemeMode {
    if (!this.features.theme()) return ThemeMode.Light;
    if (preference === ThemePreference.System) return this.system.matches ? ThemeMode.Dark : ThemeMode.Light;
    return preference === ThemePreference.Dark ? ThemeMode.Dark : ThemeMode.Light;
  }
}
