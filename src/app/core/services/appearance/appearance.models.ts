import {
  Contrast,
  CursorSize,
  DarkSurface,
  MotionPreference,
  ReadingSpacing,
  TextSize,
} from './appearance.enums';

export interface DisplaySettings {
  textSize: TextSize;
  contrast: Contrast;
  motion: MotionPreference;
  readableFont: boolean;
  /** The Cairo typeface for the whole app; off keeps the app's own font. */
  cairoFont: boolean;
  darkSurface: DarkSurface;
  underlineLinks: boolean;
  spacing: ReadingSpacing;
  cursor: CursorSize;
}

export const DEFAULT_DISPLAY: DisplaySettings = {
  textSize: TextSize.Default,
  contrast: Contrast.Normal,
  motion: MotionPreference.Scenes,
  readableFont: false,
  cairoFont: false,
  darkSurface: DarkSurface.Navy,
  underlineLinks: false,
  spacing: ReadingSpacing.Normal,
  cursor: CursorSize.Normal,
};

export interface Tone {
  f0: number;
  f1: number;
  d: number;
  g: number;
  /** A Web Audio wave, or 'bell': a sine with a soft octave partial. */
  type?: OscillatorType | 'bell';
  at?: number;
}
