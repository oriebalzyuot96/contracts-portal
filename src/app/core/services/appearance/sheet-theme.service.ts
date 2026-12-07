import { computed, DOCUMENT, effect, inject, Injectable, signal } from '@angular/core';
import { AppDisplayService } from './app-display.service';
import { AppThemeService } from './app-theme.service';
import { DarkSurface, ThemeMode } from './appearance.enums';
import { APPEARANCE_FEATURES } from './appearance-features';
import { appearanceStorage } from './appearance-storage';
import { SHEET_THEME_MAX_SAVED, SHEET_THEME_STORAGE_KEY, SheetTheme } from './sheet-theme.enums';

/**
 * The look of the open contract's pages, kept per contract. The look shown is a data attribute on
 * <html> that theme/_sheet.scss reads to tint the page images; fields, downloads and prints keep
 * the document's own colours.
 *
 * Until the person picks a look for the contract ("Auto"), the pages follow the app: Dark in the
 * dark theme (Black on the black dark surface), Original in the light theme. A picked look, even
 * Original, always wins.
 */
@Injectable({ providedIn: 'root' })
export class SheetThemeService {
  private readonly document = inject(DOCUMENT);
  private readonly appTheme = inject(AppThemeService);
  private readonly display = inject(AppDisplayService);
  readonly enabled = inject(APPEARANCE_FEATURES).sheetTheme;
  /** The look the person picked for the open contract; null while it follows the app. */
  readonly choice = signal<SheetTheme | null>(null);
  readonly auto = computed(() => this.choice() === null);
  /** The look Auto resolves to under the app's current theme. */
  readonly autoTheme = computed(() => {
    if (this.appTheme.mode() !== ThemeMode.Dark) return SheetTheme.Original;
    return this.display.settings().darkSurface === DarkSurface.Black
      ? SheetTheme.Black
      : SheetTheme.Dark;
  });
  private readonly active = signal(false);
  /** The look shown on the pages. */
  readonly theme = computed(() =>
    this.enabled && this.active() ? (this.choice() ?? this.autoTheme()) : SheetTheme.Original
  );
  private key: string | null = null;
  private screens = 0;

  constructor() {
    effect(() => this.apply(this.theme()));
  }

  /** Shows the contract's saved look. The key is any stable text that identifies the contract. */
  open(contract: string): void {
    if (!this.enabled) return;
    this.screens++;
    this.key = hash(contract);
    const saved = this.saved()[this.key];
    this.choice.set(SHEET_THEMES.includes(saved) ? (saved as SheetTheme) : null);
    this.active.set(true);
    this.apply(this.theme());
  }

  /** Back to the document's own colours when the contract screen closes. */
  close(): void {
    if (!this.enabled) return;
    this.screens = Math.max(0, this.screens - 1);
    if (this.screens > 0) return;
    this.key = null;
    this.choice.set(null);
    this.active.set(false);
    this.apply(this.theme());
  }

  /** Picks a look for the open contract; null goes back to following the app. */
  set(theme: SheetTheme | null): void {
    if (!this.enabled || !this.key) return;
    this.choice.set(theme);
    const saved = this.saved();
    delete saved[this.key];
    if (theme !== null) saved[this.key] = theme;
    const kept = Object.entries(saved).slice(-SHEET_THEME_MAX_SAVED);
    appearanceStorage.write(SHEET_THEME_STORAGE_KEY, JSON.stringify(Object.fromEntries(kept)));
    this.apply(this.theme());
  }

  private apply(theme: SheetTheme): void {
    const data = this.document.documentElement.dataset;
    if (theme === SheetTheme.Original) delete data['sheetTheme'];
    else data['sheetTheme'] = theme;
  }

  private saved(): Record<string, string> {
    try {
      const parsed = JSON.parse(appearanceStorage.read(SHEET_THEME_STORAGE_KEY) ?? '{}');
      return parsed && typeof parsed === 'object' && !Array.isArray(parsed) ? parsed : {};
    } catch {
      return {};
    }
  }
}

const SHEET_THEMES: readonly string[] = Object.values(SheetTheme);

/** A short digest, so links that carry a token are not copied into storage. */
function hash(text: string): string {
  let h = 5381;
  for (let i = 0; i < text.length; i++) h = ((h << 5) + h + text.charCodeAt(i)) | 0;
  return (h >>> 0).toString(36);
}
