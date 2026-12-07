import { MAX_MISSING_COLUMN_SHARE } from '../constants/ocr-table.constants';
import type { OcrInterval } from '../models/ocr-interval.model';

interface GapCentre {
  readonly x: number;
  readonly gap: OcrInterval;
}

const mean = (items: readonly GapCentre[]) => items.reduce((sum, item) => sum + item.x, 0) / items.length;
const contains = (gap: OcrInterval, x: number) => gap.start <= x && x <= gap.end;

/**
 * Column separators of a block of rows: the gap centres are sorted and grouped when closer than
 * `tolerance`, and each group is one separator at its mean. A group whose gaps all run across two
 * or more other separators is an empty cell, not a separator. A separator counts as present in a row
 * when one of the row's gaps contains it; null when it is missing from more than 30% of the rows
 * or when there are no separators. Sorting dominates: O(g log g + g x s) in gaps g and separators s.
 */
export function columnSeparators(rowGaps: readonly (readonly OcrInterval[])[], tolerance: number): number[] | null {
  const centres: GapCentre[] = rowGaps
    .flat()
    .map(gap => ({ x: (gap.start + gap.end) / 2, gap }))
    .sort((a, b) => a.x - b.x);
  const groups: GapCentre[][] = [];
  for (const centre of centres) {
    const last = groups[groups.length - 1];
    if (last && centre.x - last[last.length - 1].x <= tolerance) last.push(centre);
    else groups.push([centre]);
  }
  const means = groups.map(mean);
  const separators = means.filter((_, i) => !groups[i].every(item => means.filter((x, k) => k !== i && contains(item.gap, x)).length >= 2));
  if (!separators.length) return null;
  const needed = rowGaps.length * (1 - MAX_MISSING_COLUMN_SHARE);
  for (const x of separators) {
    if (rowGaps.filter(gaps => gaps.some(gap => contains(gap, x))).length < needed) return null;
  }
  return separators;
}
