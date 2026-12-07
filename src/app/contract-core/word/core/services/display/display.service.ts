import { computed, inject, Injectable, signal } from '@angular/core';
import { AccentInk, AccentPalette, Contrast, MotionPreference, parseEnum, TextSize, UiTheme } from '../../enums/display.enum';
import { StorageKey } from '../../enums/storage-key.enum';
import { ThemePreference } from '../../enums/theme.enum';
import { DisplaySettings } from '../../models/display.models';
import { StorageService } from '../storage/storage.service';
import { ThemeService } from '../theme/theme.service';
import { SoundService } from '../sound/sound.service';
import { EditorFeaturesService } from '../editor-features/editor-features.service';
import { DEFAULT_CUSTOM_ACCENT, DEFAULT_DISPLAY } from './constants/display.constants';
import { inkFor, isHexColour } from './display.util';

const DISPLAY_KEYS = Object.keys(DEFAULT_DISPLAY) as (keyof DisplaySettings)[];

/**
 * Display and accessibility choices for the editor only: accent palette, interface text size,
 * spacing, readable font, contrast, link underlines and motion. Each is written as a data attribute
 * on the editor's root element, which the --wce-* tokens and the editor's override block read; the
 * host page keeps its own look.
 */
@Injectable()
export class DisplayService {
  private readonly storage = inject(StorageService);
  private readonly theme = inject(ThemeService);
  private readonly sound = inject(SoundService);
  private readonly features = inject(EditorFeaturesService);
  private root: HTMLElement | null = null;
  readonly settings = signal<DisplaySettings>(this.read());
  readonly accent = signal(parseEnum(AccentPalette, this.storage.readText(StorageKey.Accent), AccentPalette.Indigo));
  readonly uiTheme = signal(parseEnum(UiTheme, this.storage.readText(StorageKey.UiTheme), UiTheme.Indigo));
  readonly customAccent = signal(this.readCustom());
  /** Whether any accessibility choice differs from the defaults. */
  readonly changed = computed(() => {
    const s = this.settings();
    return DISPLAY_KEYS.some((k) => s[k] !== DEFAULT_DISPLAY[k]);
  });

  /** Takes the editor's root element, attaches the theme to it and writes every choice on it before the first render. */
  attach(root: HTMLElement): void {
    this.root = root;
    this.theme.attach(root);
    this.apply();
  }

  /** Writes the theme and every display choice again after the features change. */
  refresh(): void {
    this.theme.refresh();
    this.apply();
  }

  set<K extends keyof DisplaySettings>(key: K, value: DisplaySettings[K]): void {
    this.settings.update((s) => ({ ...s, [key]: value }));
    this.storage.writeJson(StorageKey.Display, this.settings());
    this.apply();
  }

  setAccent(accent: AccentPalette): void {
    this.accent.set(accent);
    this.storage.writeText(StorageKey.Accent, accent);
    this.apply();
  }

  setUiTheme(theme: UiTheme): void {
    this.uiTheme.set(theme);
    this.storage.writeText(StorageKey.UiTheme, theme);
    this.apply();
  }

  setCustomAccent(colour: string): void {
    if (!isHexColour(colour)) return;
    this.customAccent.set(colour);
    this.storage.writeText(StorageKey.AccentCustom, colour);
    this.setAccent(AccentPalette.Custom);
  }

  resetAccessibility(): void {
    this.settings.set({ ...DEFAULT_DISPLAY });
    this.storage.writeJson(StorageKey.Display, this.settings());
    this.apply();
  }

  /** Accessibility, theme, colours and sound back to their defaults. */
  resetAll(): void {
    this.resetAccessibility();
    this.customAccent.set(DEFAULT_CUSTOM_ACCENT);
    this.storage.writeText(StorageKey.AccentCustom, DEFAULT_CUSTOM_ACCENT);
    this.setAccent(AccentPalette.Indigo);
    this.setUiTheme(UiTheme.Indigo);
    this.sound.reset();
    this.theme.setPreference(ThemePreference.System);
  }

  private apply(): void {
    const root = this.root;
    if (!root) return;
    const s = this.features.display() ? this.settings() : DEFAULT_DISPLAY;
    const accent = this.features.accentColours() ? this.accent() : AccentPalette.Indigo;
    const data = root.dataset;
    data['textSize'] = s.textSize;
    data['contrast'] = s.contrast;
    data['motion'] = s.motion;
    data['lineSpacing'] = s.lineSpacing ? 'wide' : 'normal';
    data['letterSpacing'] = s.letterSpacing ? 'wide' : 'normal';
    data['readableFont'] = s.readableFont ? 'on' : 'off';
    data['underlineLinks'] = s.underlineLinks ? 'on' : 'off';
    data['accent'] = accent;
    data['uiTheme'] = this.features.violetPalette() ? this.uiTheme() : UiTheme.Indigo;
    if (accent === AccentPalette.Custom) {
      // A colour the person picked at run time: it can only reach the tokens through a property.
      root.style.setProperty('--wce-accent-custom', this.customAccent());
      data['accentInk'] = inkFor(this.customAccent());
    } else {
      root.style.removeProperty('--wce-accent-custom');
      data['accentInk'] = AccentInk.Light;
    }
  }

  private read(): DisplaySettings {
    const saved = this.storage.readJson<Partial<DisplaySettings>>(StorageKey.Display, {}, isRecord);
    return {
      textSize: parseEnum(TextSize, saved.textSize, DEFAULT_DISPLAY.textSize),
      lineSpacing: saved.lineSpacing === true,
      letterSpacing: saved.letterSpacing === true,
      readableFont: saved.readableFont === true,
      contrast: parseEnum(Contrast, saved.contrast, DEFAULT_DISPLAY.contrast),
      underlineLinks: saved.underlineLinks === true,
      motion: parseEnum(MotionPreference, saved.motion, DEFAULT_DISPLAY.motion),
    };
  }

  private readCustom(): string {
    const saved = this.storage.readText(StorageKey.AccentCustom);
    return saved && isHexColour(saved) ? saved : DEFAULT_CUSTOM_ACCENT;
  }
}

function isRecord(value: unknown): value is Partial<DisplaySettings> {
  return !!value && typeof value === 'object' && !Array.isArray(value);
}
