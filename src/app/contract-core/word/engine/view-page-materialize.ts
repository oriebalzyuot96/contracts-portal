/**
 * Which page indices must be materialized (drawn) around the viewport — eigenpal / SuperDoc overscan pattern.
 * Pins keep caret, selection ends, and search hits outside the lazy pending set.
 */
export function pagesToMaterialize(
  viewportFrom: number,
  viewportTo: number,
  pageCount: number,
  pins: Iterable<number> = [],
  ahead = 2
): [number, number] {
  let lo = Math.max(0, viewportFrom - ahead);
  let hi = Math.min(pageCount, viewportTo + ahead);
  for (const p of pins) {
    if (p < 0 || p >= pageCount) continue;
    lo = Math.min(lo, Math.max(0, p - ahead));
    hi = Math.max(hi, Math.min(pageCount, p + ahead + 1));
  }
  return [lo, hi];
}