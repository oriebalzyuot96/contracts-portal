import type { EffectTab } from '../types/fill-effects.types';

/** The translated name of each Fill Effects tab. */
export const FILL_TAB_KEYS: Record<EffectTab, string> = {
  gradient: 'WORD_EDITOR_FILL_TAB_GRADIENT',
  pattern: 'WORD_EDITOR_FILL_TAB_PATTERN',
  picture: 'WORD_EDITOR_FILL_TAB_PICTURE',
};

/** The translated name of each preset gradient, by its id. */
export const FILL_GRADIENT_KEYS: Record<string, string> = {
  dawn: 'WORD_EDITOR_FILL_GRADIENT_DAWN',
  dusk: 'WORD_EDITOR_FILL_GRADIENT_DUSK',
  ocean: 'WORD_EDITOR_FILL_GRADIENT_OCEAN',
  calm: 'WORD_EDITOR_FILL_GRADIENT_CALM',
  fog: 'WORD_EDITOR_FILL_GRADIENT_FOG',
  parchment: 'WORD_EDITOR_FILL_GRADIENT_PARCHMENT',
  gold: 'WORD_EDITOR_FILL_GRADIENT_GOLD',
  silver: 'WORD_EDITOR_FILL_GRADIENT_SILVER',
};
