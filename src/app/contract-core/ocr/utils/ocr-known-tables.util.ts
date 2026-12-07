import { INSIDE_SHARE } from '../constants/ocr-layout.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrTable } from '../models/ocr-table.model';
import { insideShare } from './ocr-box.util';

/** The lines that are not already inside one of the tables. O(lines x tables). */
export function linesOutside(lines: readonly OcrLine[], known: readonly OcrTable[]): OcrLine[] {
  return lines.filter(line => !known.some(table => insideShare(line.box, table.box) >= INSIDE_SHARE));
}

/** True when a table sits vertically between the two boxes (upper above lower), so rows must not join across it. */
export function tableBetween(upper: OcrBox, lower: OcrBox, known: readonly OcrTable[]): boolean {
  const top = upper.y + upper.height / 2;
  const bottom = lower.y + lower.height / 2;
  return known.some(table => table.box.y + table.box.height / 2 > top && table.box.y + table.box.height / 2 < bottom);
}
