import type { PdfPageSize } from '../types/pdf-feature-host.types';
import { SheetSize } from '../enums/n-up-sheet-size.enum';

/** Portrait sheet sizes in points. */
export const SHEET_SIZES: Readonly<Record<SheetSize, PdfPageSize>> = {
  [SheetSize.A4]: { width: 595.28, height: 841.89 },
  [SheetSize.A3]: { width: 841.89, height: 1190.55 },
  [SheetSize.Letter]: { width: 612, height: 792 },
  [SheetSize.Legal]: { width: 612, height: 1008 },
};
