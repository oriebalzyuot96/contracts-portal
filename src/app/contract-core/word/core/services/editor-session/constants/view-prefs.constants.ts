import { DocView } from '../../../../engine/view-modes';
import { ReadColor, ReadColumn } from '../../../enums/reader-options.enum';
import type { ViewPrefs } from '../models/view-prefs.model';

/** Fewest and most pages Multiple Pages puts across. */
export const MULTI_PAGES_MIN = 2;
export const MULTI_PAGES_MAX = 8;

export const DEFAULT_VIEW_PREFS: ViewPrefs = {
  layout: DocView.Print,
  pages: null,
  split: null,
  readPaged: true,
  tight: false,
  grid: false,
  rulers: false,
  tableResize: true,
  multiCount: MULTI_PAGES_MIN,
  sideToSide: false,
  reader: {
    focus: 0,
    spacing: false,
    column: ReadColumn.Moderate,
    color: ReadColor.None,
    syllables: false,
  },
};
