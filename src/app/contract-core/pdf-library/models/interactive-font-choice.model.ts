import type { AppearanceFont, DefaultAppearance } from '../types/interactive-appearance.types';

export interface FontChoice {
  da: DefaultAppearance;
  font?: AppearanceFont;
  reason?: string;
}
