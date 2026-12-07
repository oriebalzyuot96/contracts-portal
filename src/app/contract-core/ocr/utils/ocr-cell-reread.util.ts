import { CELL_INK_INSET, CELL_INK_SHARE, CELL_REREAD_CONFIDENCE } from '../constants/ocr-table.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrCellReader } from '../models/ocr-cell-reader.model';
import type { OcrInkMask } from '../models/ocr-ink-mask.model';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrTable } from '../models/ocr-table.model';

function inside(box: OcrBox, x: number, y: number): boolean {
  return x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height;
}

/** Weakest word confidence per cell (keyed `row:col`), taking each word to belong to the cell holding its centre. O(words x cells). */
export function cellConfidences(table: OcrTable, lines: readonly OcrLine[]): Map<string, number> {
  const result = new Map<string, number>();
  for (const line of lines) {
    for (const word of line.words) {
      const x = word.box.x + word.box.width / 2;
      const y = word.box.y + word.box.height / 2;
      const cell = table.cells.find(item => inside(item.box, x, y));
      if (!cell) continue;
      const key = `${cell.row}:${cell.col}`;
      result.set(key, Math.min(result.get(key) ?? 1, word.confidence));
    }
  }
  return result;
}

/** Share of the cell's inner area (rules cut off) that is ink. O(cell area). */
export function cellInkShare(ink: OcrInkMask, box: OcrBox): number {
  const x0 = Math.max(0, Math.round(box.x) + CELL_INK_INSET);
  const y0 = Math.max(0, Math.round(box.y) + CELL_INK_INSET);
  const x1 = Math.min(ink.width, Math.round(box.x + box.width) - CELL_INK_INSET);
  const y1 = Math.min(ink.height, Math.round(box.y + box.height) - CELL_INK_INSET);
  if (x1 <= x0 || y1 <= y0) return 0;
  let hits = 0;
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) hits += ink.data[y * ink.width + x];
  return hits / ((x1 - x0) * (y1 - y0));
}

/**
 * Reads again the cells that are weak: a word below 0.7 confidence, or no text although the cell
 * holds ink. The reader's text replaces the cell's only when its confidence is higher. Returns a new
 * map. One reader call per weak cell; `ink` is needed only to find empty cells that hold ink.
 */
export function rereadWeakCells(
  table: OcrTable,
  lines: readonly OcrLine[],
  text: ReadonlyMap<string, string>,
  reader: OcrCellReader,
  ink: OcrInkMask | null
): Map<string, string> {
  const result = new Map(text);
  const confidence = cellConfidences(table, lines);
  for (const cell of table.cells) {
    const key = `${cell.row}:${cell.col}`;
    const current = confidence.get(key);
    const weak = current !== undefined ? current < CELL_REREAD_CONFIDENCE : !text.get(key) && !!ink && cellInkShare(ink, cell.box) >= CELL_INK_SHARE;
    if (!weak) continue;
    const read = reader.read(cell.box);
    if (read && read.text.trim() && read.confidence > (current ?? 0)) result.set(key, read.text);
  }
  return result;
}
