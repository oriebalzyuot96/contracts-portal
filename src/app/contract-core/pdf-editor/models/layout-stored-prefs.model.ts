import type { LayoutPrefs } from './layout-prefs.model';

/**
 * The layout choices as kept in storage. The handle style is kept as `handleStyle` and the canvas
 * as `canvas`: the older `resizeHandles` and `background` values were written on every visit, so
 * they hold the old defaults, not choices.
 */
export type StoredLayoutPrefs = Omit<LayoutPrefs, 'resizeHandles' | 'background'> & {
  readonly handleStyle?: LayoutPrefs['resizeHandles'];
  readonly canvas?: LayoutPrefs['background'];
};
