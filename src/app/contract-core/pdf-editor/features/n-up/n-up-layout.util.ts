import type { PdfPageSize } from '../../types/pdf-feature-host.types';
import { NUpOrder } from '../../enums/n-up-order.enum';
import { PagesPerSheet } from '../../enums/n-up-pages-per-sheet.enum';
import { SheetOrientation } from '../../enums/n-up-sheet-orientation.enum';
import type { NUpSettings, SheetCell, SheetGrid, SheetPlan } from '../../types/n-up.types';
import { SHEET_SIZES } from '../../constants/n-up.constants';
/** Whether the sheet lies on its side: asked for, or what suits the pages per sheet. */
export function isLandscape(settings: NUpSettings): boolean {
  if (settings.order === NUpOrder.Booklet) return true;
  if (settings.orientation !== SheetOrientation.Auto) {
    return settings.orientation === SheetOrientation.Landscape;
  }
  return settings.perSheet === PagesPerSheet.Two || settings.perSheet === PagesPerSheet.Six;
}

export function sheetSize(settings: NUpSettings): PdfPageSize {
  const { width, height } = SHEET_SIZES[settings.size];
  return isLandscape(settings) ? { width: height, height: width } : { width, height };
}

/** Columns and rows for the pages per sheet: the longer side of the sheet gets more of them. */
export function sheetGrid(perSheet: PagesPerSheet, landscape: boolean): SheetGrid {
  switch (perSheet) {
    case PagesPerSheet.Two:
      return landscape ? { columns: 2, rows: 1 } : { columns: 1, rows: 2 };
    case PagesPerSheet.Four:
      return { columns: 2, rows: 2 };
    case PagesPerSheet.Six:
      return landscape ? { columns: 3, rows: 2 } : { columns: 2, rows: 3 };
    case PagesPerSheet.Nine:
      return { columns: 3, rows: 3 };
  }
}

/** Booklet works with two pages per sheet only. */
export function effectivePerSheet(settings: NUpSettings): PagesPerSheet {
  return settings.order === NUpOrder.Booklet ? PagesPerSheet.Two : settings.perSheet;
}

/**
 * The page for each place of each sheet, in place order (row by row from the top-left). A
 * booklet pairs the last page with the first, the second with the one before last, and so on,
 * so the printed sheets fold into reading order; empty places are null.
 */
export function pageOrder(pageCount: number, settings: NUpSettings): (number | null)[][] {
  if (settings.order === NUpOrder.Booklet) {
    const padded = Math.ceil(pageCount / 4) * 4;
    const at = (index: number): number | null => (index < pageCount ? index : null);
    const sides: (number | null)[][] = [];
    for (let side = 0; side < padded / 2; side++) {
      const outer = at(padded - 1 - side);
      const inner = at(side);
      const pair = side % 2 === 0 ? [outer, inner] : [inner, outer];
      sides.push(settings.rightToLeft ? [pair[1], pair[0]] : pair);
    }
    return sides;
  }
  const { columns, rows } = sheetGrid(settings.perSheet, isLandscape(settings));
  const perSheet = columns * rows;
  const sheets: (number | null)[][] = [];
  for (let first = 0; first < pageCount; first += perSheet) {
    const places = new Array<number | null>(perSheet).fill(null);
    for (let offset = 0; offset < perSheet && first + offset < pageCount; offset++) {
      const byRows = settings.order === NUpOrder.Rows;
      const row = byRows ? Math.floor(offset / columns) : offset % rows;
      const step = byRows ? offset % columns : Math.floor(offset / rows);
      const column = settings.rightToLeft ? columns - 1 - step : step;
      places[row * columns + column] = first + offset;
    }
    sheets.push(places);
  }
  return sheets;
}

/** Every sheet with its places measured out: margins around, gaps between. */
export function planSheets(pageCount: number, settings: NUpSettings): SheetPlan[] {
  const size = sheetSize(settings);
  const { columns, rows } = sheetGrid(effectivePerSheet(settings), isLandscape(settings));
  const margin = Math.max(0, settings.margin);
  const gap = Math.max(0, settings.gap);
  const cellWidth = (size.width - 2 * margin - (columns - 1) * gap) / columns;
  const cellHeight = (size.height - 2 * margin - (rows - 1) * gap) / rows;
  if (cellWidth <= 0 || cellHeight <= 0) return [];
  return pageOrder(pageCount, settings).map(places => ({
    width: size.width,
    height: size.height,
    cells: places.map(
      (page, index): SheetCell => ({
        page,
        x: margin + (index % columns) * (cellWidth + gap),
        y: margin + Math.floor(index / columns) * (cellHeight + gap),
        width: cellWidth,
        height: cellHeight,
      })
    ),
  }));
}
