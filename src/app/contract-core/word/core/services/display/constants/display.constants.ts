import { Contrast, MotionPreference, TextSize } from '../../../enums/display.enum';
import { DisplaySettings } from '../../../models/display.models';

export const DEFAULT_DISPLAY: DisplaySettings = {
  textSize: TextSize.Default,
  lineSpacing: false,
  letterSpacing: false,
  readableFont: false,
  contrast: Contrast.Normal,
  underlineLinks: false,
  motion: MotionPreference.System,
};

/** Starting value of the colour picker: the default indigo accent (as data, not as a style). */
export const DEFAULT_CUSTOM_ACCENT = '#4f46e5';
