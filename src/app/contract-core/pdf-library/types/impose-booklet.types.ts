import type { BindingEdge } from '../enums/impose-binding-edge.enum';
import type { SheetOrientation } from '../enums/impose-sheet-orientation.enum';
import type { SheetSide } from '../enums/impose-sheet-side.enum';

export interface BookletOptions {
  /** Sheet size in points, either way round; A4 by default. */
  sheet?: [number, number];
  /** Landscape (default) puts the long edge across, so two portrait pages sit side by side. */
  orientation?: SheetOrientation;
  /** Left by default; right reverses the order of every sheet side (Arabic documents). */
  binding?: BindingEdge;
  /** Space between the pages and the sheet's outer edges, in points. Default 18. */
  margin?: number;
  /** Space between the two pages across the fold, in points. Default 18. */
  gutter?: number;
  /**
   * Creep compensation: points each sheet's pages move toward the fold, per sheet counted from the
   * outermost (which does not move), so pages of inner sheets do not drift outward once folded.
   */
  creep?: number;
  /** Short marks where the sheet is folded. */
  foldMarks?: boolean;
  /** Corner marks around each page. */
  cropMarks?: boolean;
}

/** One printed side: the 0-based source pages on its left and right halves (null for a blank). */
export interface BookletSide {
  /** 0-based sheet, counted from the outermost. */
  sheet: number;
  side: SheetSide;
  left: number | null;
  right: number | null;
}
