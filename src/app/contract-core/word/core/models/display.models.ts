import { Contrast, MotionPreference, TextSize } from '../enums/display.enum';

/** The display and accessibility choices, saved together. */
export interface DisplaySettings {
  textSize: TextSize;
  lineSpacing: boolean;
  letterSpacing: boolean;
  readableFont: boolean;
  contrast: Contrast;
  underlineLinks: boolean;
  motion: MotionPreference;
}
