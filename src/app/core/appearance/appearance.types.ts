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
  darkSurface: DarkSurface;
  underlineLinks: boolean;
  spacing: ReadingSpacing;
  cursor: CursorSize;
}

export const DEFAULT_DISPLAY: DisplaySettings = {
  textSize: TextSize.Default,
  contrast: Contrast.Normal,
  motion: MotionPreference.System,
  readableFont: false,
  darkSurface: DarkSurface.Navy,
  underlineLinks: false,
  spacing: ReadingSpacing.Normal,
  cursor: CursorSize.Normal,
};
