/**
 * How many of the listed parts still belong to the previewed (first) page after `picked` were
 * joined into one. The parts of the first page come first in the list. Returns null when the join
 * took parts of the first page together with parts of a later page: the joined part then has no
 * place on the previewed picture.
 */
export function previewCountAfterMerge(count: number, picked: readonly number[], before: number, after: number): number | null {
  const removed = before - after;
  if (removed <= 0) return count;
  const chosen = [...new Set(picked)].filter(index => index >= 0 && index < before);
  const inside = chosen.filter(index => index < count).length;
  if (inside === 0) return count;
  return inside === chosen.length ? count - removed : null;
}

/** The same count after the part at `index` was cut in two. */
export function previewCountAfterSplit(count: number, index: number, before: number, after: number): number {
  return after > before && index < count ? count + (after - before) : count;
}
