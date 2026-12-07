import { computed, DOCUMENT, inject, Injectable, signal } from '@angular/core';
import {
  AppearanceStorageKey,
  Contrast,
  DarkSurface,
  CursorSize,
  MotionPreference,
  parseEnum,
  ReadingSpacing,
  TextSize,
} from './appearance.enums';
import { DEFAULT_DISPLAY, DisplaySettings } from './appearance.models';
import { appearanceStorage } from './appearance-storage';
import { APPEARANCE_FEATURES } from './appearance-features';
import { runViewTransition, ViewTransitionKind } from './view-transition.util';

const TEXT_STEPS = [TextSize.Small, TextSize.Default, TextSize.Large, TextSize.Larger];

/**
 * Accessibility choices for the whole app: text size, reading spacing, a readable font, link
 * underlines, cursor size, contrast and motion. Each is a data attribute on <html> that
 * theme/_a11y.scss and theme/_motion.scss read. With the panel switched off in the environment,
 * saved choices are ignored and the defaults apply.
 */
@Injectable({ providedIn: 'root' })
export class AppDisplayService {
  private readonly document = inject(DOCUMENT);
  readonly enabled = inject(APPEARANCE_FEATURES).accessibilityPanel;
  readonly settings = signal<DisplaySettings>(this.enabled ? this.read() : { ...DEFAULT_DISPLAY });
  readonly changed = computed(
    () => JSON.stringify(this.settings()) !== JSON.stringify(DEFAULT_DISPLAY)
  );

  readonly canIncreaseText = computed(
    () => TEXT_STEPS.indexOf(this.settings().textSize) < TEXT_STEPS.length - 1
  );
  readonly canDecreaseText = computed(() => TEXT_STEPS.indexOf(this.settings().textSize) > 0);

  constructor() {
    this.apply();
  }

  private applyAnimated(kind: ViewTransitionKind): void {
    runViewTransition(this.document, () => this.apply(), kind);
  }

  /** One step larger; stops at the largest. */
  increaseText(): void {
    this.stepText(1);
  }

  /** One step smaller; stops at the smallest. */
  decreaseText(): void {
    this.stepText(-1);
  }

  private stepText(direction: 1 | -1): void {
    const next = TEXT_STEPS[TEXT_STEPS.indexOf(this.settings().textSize) + direction];
    if (next) this.set('textSize', next);
  }

  set<K extends keyof DisplaySettings>(key: K, value: DisplaySettings[K]): void {
    if (!this.enabled) return;
    this.settings.update(s => ({ ...s, [key]: value }));
    this.save(key === 'contrast' ? ViewTransitionKind.Reveal : ViewTransitionKind.Fade);
  }

  reset(): void {
    this.settings.set({ ...DEFAULT_DISPLAY });
    this.save();
  }

  /** Contrast changes every colour, so it reveals like the theme; the rest cross-fade. */
  private save(kind: ViewTransitionKind = ViewTransitionKind.Fade): void {
    appearanceStorage.write(AppearanceStorageKey.Display, JSON.stringify(this.settings()));
    this.applyAnimated(kind);
  }

  private apply(): void {
    const s = this.settings();
    const data = this.document.documentElement.dataset;
    data['textSize'] = s.textSize;
    data['motion'] = s.motion;
    data['readableFont'] = s.readableFont ? 'on' : 'off';
    data['cairoFont'] = s.cairoFont ? 'on' : 'off';
    if (s.darkSurface === DarkSurface.Navy) delete data['darkSurface'];
    else data['darkSurface'] = s.darkSurface;
    data['underlineLinks'] = s.underlineLinks ? 'on' : 'off';
    data['spacing'] = s.spacing;
    data['cursor'] = s.cursor;
    if (s.contrast === Contrast.Normal) delete data['contrast'];
    else data['contrast'] = s.contrast;
  }

  private read(): DisplaySettings {
    let saved: Partial<DisplaySettings> = {};
    try {
      const parsed = JSON.parse(appearanceStorage.read(AppearanceStorageKey.Display) ?? '{}');
      if (parsed && typeof parsed === 'object' && !Array.isArray(parsed)) saved = parsed;
    } catch {
      saved = {};
    }
    return {
      textSize: parseEnum(TextSize, saved.textSize, DEFAULT_DISPLAY.textSize),
      contrast: parseEnum(Contrast, saved.contrast, DEFAULT_DISPLAY.contrast),
      motion: parseEnum(MotionPreference, saved.motion, DEFAULT_DISPLAY.motion),
      readableFont: saved.readableFont === true,
      cairoFont: saved.cairoFont === true,
      darkSurface: parseEnum(DarkSurface, saved.darkSurface, DEFAULT_DISPLAY.darkSurface),
      underlineLinks: saved.underlineLinks === true,
      spacing: parseEnum(ReadingSpacing, saved.spacing, DEFAULT_DISPLAY.spacing),
      cursor: parseEnum(CursorSize, saved.cursor, DEFAULT_DISPLAY.cursor),
    };
  }
}
