import { DocView } from '../../../../engine/view-modes';
import { PagePreset } from '../../../enums/page-preset.enum';
import { ReadColor, ReadColumn, ReadFocus } from '../../../enums/reader-options.enum';

/** Read mode's Immersive Reader choices. */
export interface ReaderPrefs {
  /** Lines the line focus leaves bright; 0 is off. */
  focus: ReadFocus;
  /** Wider gaps between letters, words and lines. */
  spacing: boolean;
  column: ReadColumn;
  color: ReadColor;
  /** A mark between the syllables of English words. */
  syllables: boolean;
}

/** The view choices kept for the person between visits (read mode is never kept). */
export interface ViewPrefs {
  layout: DocView;
  pages: PagePreset | null;
  /** Split window's top pane share, or null when the window is not split. */
  split: number | null;
  /** Read mode turns screens (true) or scrolls (false). */
  readPaged: boolean;
  /** Page gaps hidden: the pages touch, as one sheet (Hide white space). */
  tight: boolean;
  grid: boolean;
  rulers: boolean;
  /** Table borders can be dragged to resize columns and rows. */
  tableResize: boolean;
  /** Pages across for Multiple Pages. */
  multiCount: number;
  /** Page Movement: pages stand in one row and scroll sideways. */
  sideToSide: boolean;
  reader: ReaderPrefs;
}
