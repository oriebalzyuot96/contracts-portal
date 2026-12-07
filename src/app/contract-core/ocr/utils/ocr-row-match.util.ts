import { GAP_MATCH_SHARE } from '../constants/ocr-table.constants';
import type { OcrInterval } from '../models/ocr-interval.model';
import { overlapLength } from './ocr-gap-intervals.util';

/**
 * Two rows match when every gap of the one with fewer gaps overlaps a gap of the other by at least
 * half the narrower of the two. Both sets are sorted, so one merge-like sweep decides it: O(a + b).
 */
export function rowsMatch(a: readonly OcrInterval[], b: readonly OcrInterval[]): boolean {
  if (!a.length || !b.length) return false;
  const [short, long] = a.length <= b.length ? [a, b] : [b, a];
  let from = 0;
  for (const gap of short) {
    while (from < long.length && long[from].end <= gap.start) from++;
    let matched = false;
    for (let k = from; k < long.length && long[k].start < gap.end; k++) {
      const narrow = Math.min(gap.end - gap.start, long[k].end - long[k].start);
      if (overlapLength(gap, long[k]) >= narrow * GAP_MATCH_SHARE) {
        matched = true;
        break;
      }
    }
    if (!matched) return false;
  }
  return true;
}

/**
 * For each row, the number of consecutive matching neighbours above plus below it.
 * `matchesNext[i]` says whether row i matches row i + 1. Two passes: O(n).
 */
export function rowScores(matchesNext: readonly boolean[]): number[] {
  const count = matchesNext.length + 1;
  const up = new Array<number>(count).fill(0);
  const down = new Array<number>(count).fill(0);
  for (let i = 1; i < count; i++) up[i] = matchesNext[i - 1] ? up[i - 1] + 1 : 0;
  for (let i = count - 2; i >= 0; i--) down[i] = matchesNext[i] ? down[i + 1] + 1 : 0;
  return up.map((value, i) => value + down[i]);
}

/** Groups of consecutive row indices that are kept (score at least `minimum`) and match each other. O(n). */
export function matchedRuns(matchesNext: readonly boolean[], minimum: number): number[][] {
  const scores = rowScores(matchesNext);
  const runs: number[][] = [];
  let current: number[] = [];
  scores.forEach((score, i) => {
    const kept = score >= minimum;
    if (kept && current.length > 0 && matchesNext[i - 1]) current.push(i);
    else {
      if (current.length) runs.push(current);
      current = kept ? [i] : [];
    }
  });
  if (current.length) runs.push(current);
  return runs;
}
