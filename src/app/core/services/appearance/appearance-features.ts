import { InjectionToken } from '@angular/core';
import { environment } from 'src/environments/environment';

export interface AppearanceFeatures {
  /** The light/dark toggle. Off: every page stays light. */
  theme: boolean;
  /** The accessibility panel. Off: the panel is hidden and its saved choices are not applied. */
  accessibilityPanel: boolean;
  /** Interface sounds. Off: nothing plays and the sound switch is hidden. */
  sound: boolean;
  /** The per-contract page look menu. Off: the menu is hidden and pages keep their own colours. */
  sheetTheme: boolean;
  /** The Reading tab of the page look menu: reading ruler, underlined links and text settings. */
  contractReading: boolean;
}

/** Switched per environment in `environment.appearance`; tests provide their own value. */
export const APPEARANCE_FEATURES = new InjectionToken<AppearanceFeatures>('APPEARANCE_FEATURES', {
  providedIn: 'root',
  factory: () => ({
    theme: environment.appearance?.isThemeEnabled ?? true,
    accessibilityPanel: environment.appearance?.isAccessibilityPanelEnabled ?? true,
    sound: environment.appearance?.isSoundEnabled ?? true,
    sheetTheme: environment.appearance?.isSheetThemeEnabled ?? true,
    contractReading: environment.appearance?.isContractReadingEnabled ?? true,
  }),
});
