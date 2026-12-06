import { computed, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import {
  AppearanceStorageKey,
  Contrast,
  CursorSize,
  DarkSurface,
  MotionPreference,
  parseEnum,
  ReadingSpacing,
  TextSize,
} from './appearance.enums';
import { DEFAULT_DISPLAY, DisplaySettings } from './appearance.types';
import { safeStorage } from './safe-storage';

const TEXT_STEPS: readonly TextSize[] = [TextSize.Small, TextSize.Default, TextSize.Large, TextSize.Larger];

/**
 * Accessibility choices for the whole app. Each is a data attribute on <html> that
 * styles/_a11y.scss reads, the same contract as the Digital Contracts appearance panel.
 */
@Injectable({ providedIn: 'root' })
export class DisplayService {
  private readonly document = inject(DOCUMENT);
  readonly settings = signal<DisplaySettings>(this.read());
  readonly changed = computed(() => JSON.stringify(this.settings()) !== JSON.stringify(DEFAULT_DISPLAY));
  readonly textStep = computed(() => TEXT_STEPS.indexOf(this.settings().textSize));
  readonly canIncreaseText = computed(() => this.textStep() < TEXT_STEPS.length - 1);
  readonly canDecreaseText = computed(() => this.textStep() > 0);

  constructor() {
    this.apply();
  }

  increaseText(): void {
    this.stepText(1);
  }

  decreaseText(): void {
    this.stepText(-1);
  }

  set<K extends keyof DisplaySettings>(key: K, value: DisplaySettings[K]): void {
    this.settings.update(s => ({ ...s, [key]: value }));
    this.save();
  }

  reset(): void {
    this.settings.set({ ...DEFAULT_DISPLAY });
    this.save();
  }

  private stepText(direction: 1 | -1): void {
    const next = TEXT_STEPS[this.textStep() + direction];
    if (next) this.set('textSize', next);
  }

  private save(): void {
    safeStorage.write(AppearanceStorageKey.Display, JSON.stringify(this.settings()));
    this.apply();
  }

  private apply(): void {
    const s = this.settings();
    const data = this.document.documentElement.dataset;
    data['textSize'] = s.textSize;
    data['motion'] = s.motion;
    data['readableFont'] = s.readableFont ? 'on' : 'off';
    data['underlineLinks'] = s.underlineLinks ? 'on' : 'off';
    data['spacing'] = s.spacing;
    data['cursor'] = s.cursor;
    if (s.darkSurface === DarkSurface.Navy) delete data['darkSurface'];
    else data['darkSurface'] = s.darkSurface;
    if (s.contrast === Contrast.Normal) delete data['contrast'];
    else data['contrast'] = s.contrast;
  }

  private read(): DisplaySettings {
    let saved: Partial<DisplaySettings> = {};
    try {
      const parsed: unknown = JSON.parse(safeStorage.read(AppearanceStorageKey.Display) ?? '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) saved = parsed as Partial<DisplaySettings>;
    } catch {
      saved = {};
    }
    return {
      textSize: parseEnum(TextSize, saved.textSize, DEFAULT_DISPLAY.textSize),
      contrast: parseEnum(Contrast, saved.contrast, DEFAULT_DISPLAY.contrast),
      motion: parseEnum(MotionPreference, saved.motion, DEFAULT_DISPLAY.motion),
      readableFont: saved.readableFont === true,
      darkSurface: parseEnum(DarkSurface, saved.darkSurface, DEFAULT_DISPLAY.darkSurface),
      underlineLinks: saved.underlineLinks === true,
      spacing: parseEnum(ReadingSpacing, saved.spacing, DEFAULT_DISPLAY.spacing),
      cursor: parseEnum(CursorSize, saved.cursor, DEFAULT_DISPLAY.cursor),
    };
  }
}
