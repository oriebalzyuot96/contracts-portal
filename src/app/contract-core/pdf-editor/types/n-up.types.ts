import type { NUpOrder } from '../enums/n-up-order.enum';
import type { PagesPerSheet } from '../enums/n-up-pages-per-sheet.enum';
import type { SheetOrientation } from '../enums/n-up-sheet-orientation.enum';
import type { SheetSize } from '../enums/n-up-sheet-size.enum';

export interface NUpSettings {
  readonly perSheet: PagesPerSheet;
  readonly order: NUpOrder;
  /** Pages run from the right, as an Arabic document is read. */
  readonly rightToLeft: boolean;
  readonly size: SheetSize;
  readonly orientation: SheetOrientation;
  /** Space around the sheet's edge, in points. */
  readonly margin: number;
  /** Space between pages, in points. */
  readonly gap: number;
  readonly borders: boolean;
}

/** A place on a sheet, in points from the sheet's top-left corner. */
export interface SheetCell {
  /** The page shown here (0-based); null for a place left empty. */
  readonly page: number | null;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface SheetPlan {
  readonly width: number;
  readonly height: number;
  readonly cells: readonly SheetCell[];
}

export interface SheetGrid {
  readonly columns: number;
  readonly rows: number;
}
