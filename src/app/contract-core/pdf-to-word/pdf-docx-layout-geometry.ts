import type { DocxFrame, DocxSourceLine } from './pdf-docx.types';

const BARE_MARKER = /^(?:[•◦▪■●○‣·\-–—*]|\(?\d{1,3}[.)]|\(?[٠-٩۰-۹]{1,3}[.)\-]|\(?[a-zA-Z][.)]|\(?[أبتثجحخدذرزسشصضطظعغفقكلمنهوي][.)\-]|\(?[ivxlcdmIVXLCDM]{1,6}[.)])$/;
const SIDE_SLACK = 6;
export const LAST_COLUMN_SLACK = 8;
export const centreOf = (line: DocxSourceLine): number => line.y + line.height / 2;
export const rightOf = (line: DocxSourceLine): number => line.x + line.width;
export const isBareMarker = (line: DocxSourceLine): boolean => BARE_MARKER.test(line.text.trim());

export function columnsFrom(starts: readonly number[], frame: DocxFrame, reach: number): { left: number; right: number }[] {
  return starts.map((left, i) => ({ left, right: i + 1 < starts.length ? starts[i + 1] : Math.max(frame.right, reach + LAST_COLUMN_SLACK) }));
}

export function columnIndex(starts: readonly number[], line: DocxSourceLine): number {
  let index = -1;
  starts.forEach((start, i) => {
    if (line.x >= start - SIDE_SLACK) index = i;
  });
  return index;
}

/** The column whose horizontal band overlaps the piece most (Tabula stream assignment); otherwise `columnIndex`. */
export function columnForPiece(starts: readonly number[], piece: DocxSourceLine, reach: number): number {
  const right = rightOf(piece);
  let best = -1;
  let overlap = 0;
  starts.forEach((start, index) => {
    const end = starts[index + 1] ?? Math.max(reach, right) + LAST_COLUMN_SLACK;
    const share = Math.min(right, end) - Math.max(piece.x, start);
    if (share > overlap) {
      overlap = share;
      best = index;
    }
  });
  return overlap > 0 ? best : columnIndex(starts, piece);
}

/**
 * The column a line belongs to. A line that starts just before the next column but lives in it —
 * a right-aligned line that grew wider — stays in that column instead of ending the column run.
 */
export function columnOfLine(starts: readonly number[], line: DocxSourceLine, reach: number): number {
  const byStart = columnIndex(starts, line);
  if (fitsColumn(starts, byStart, line)) return byStart;
  const byOverlap = columnForPiece(starts, line, reach);
  return fitsColumn(starts, byOverlap, line) ? byOverlap : byStart;
}

/** Whether the line stays inside the column it starts in. */
export function fitsColumn(starts: readonly number[], index: number, line: DocxSourceLine): boolean {
  if (index < 0) return false;
  const next = starts[index + 1];
  return next === undefined || rightOf(line) <= next - 2;
}

/** How many columns a piece covers. */
export function spanOf(starts: readonly number[], piece: DocxSourceLine, reach = rightOf(piece)): number {
  const at = columnForPiece(starts, piece, reach);
  return starts.reduce((last, start, i) => (start <= rightOf(piece) - 2 ? i : last), at) - at + 1;
}

/** A piece that runs on past the start of the next column, from a column start, covers that column too. */
export function spansWholeColumns(starts: readonly number[], index: number, piece: DocxSourceLine): boolean {
  const next = starts[index + 1];
  return next !== undefined && rightOf(piece) > next && piece.x - starts[index] <= SIDE_SLACK;
}
