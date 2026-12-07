import { BookletSheetSize } from '../enums/booklet-sheet-size.enum';

/** Sheet sizes in PDF points, portrait. */
export const BOOKLET_SHEET_POINTS: Readonly<Record<BookletSheetSize, [number, number]>> = {
  [BookletSheetSize.A4]: [595.28, 841.89],
  [BookletSheetSize.A3]: [841.89, 1190.55],
  [BookletSheetSize.Letter]: [612, 792],
};
