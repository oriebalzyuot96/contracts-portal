import type { OcrInterval } from '../models/ocr-interval.model';
import { overlapLength } from './ocr-gap-intervals.util';

/**
 * Says which header cell sits over each body column, or null when the first row is not a spanning
 * header: every header cell must overlap at least two body columns and no body column may be
 * overlapped by two header cells. Columns no header cell touches get a group of their own.
 * O(header cells x columns).
 */
export function headerColumnGroups(headerCells: readonly OcrInterval[], colEdges: readonly number[]): number[] | null {
  const columns = colEdges.length - 1;
  if (headerCells.length < 2 || columns < 4) return null;
  const owner = new Array<number>(columns).fill(-1);
  for (let h = 0; h < headerCells.length; h++) {
    let covered = 0;
    for (let c = 0; c < columns; c++) {
      if (overlapLength(headerCells[h], { start: colEdges[c], end: colEdges[c + 1] }) <= 0) continue;
      if (owner[c] !== -1) return null;
      owner[c] = h;
      covered++;
    }
    if (covered < 2) return null;
  }
  return owner.map((group, c) => (group === -1 ? headerCells.length + c : group));
}
