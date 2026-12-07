import { GUTTER_RATIO, MIN_COLUMN_SHARE, ROW_MATCH_MIN, ROW_MATCH_SHARE, SIDE_BY_SIDE_SHARE, SPANNING_RATIO, TABLE_CELL_WIDTH_SHARE } from '../constants/ocr-columns.constants';
import type { OcrBox } from '../models/ocr-box.model';
import { readingOrder } from './ocr-text-regions.util';

/** True when the lines of one side sit on the same rows as the lines of the other: a table, whose words belong together by row. O(n log n). */
function onSameRows(left: readonly { box: OcrBox }[], right: readonly { box: OcrBox }[], pageWidth: number): boolean {
  const all = [...left, ...right];
  if (all.reduce((sum, item) => sum + item.box.width, 0) / all.length >= pageWidth * TABLE_CELL_WIDTH_SHARE) return false;
  const smaller = left.length <= right.length ? left : right;
  const larger = smaller === left ? right : left;
  const centres = larger.map(item => ({ y: item.box.y + item.box.height / 2, h: item.box.height })).sort((a, b) => a.y - b.y);
  let matched = 0;
  let from = 0;
  for (const item of smaller.slice().sort((a, b) => a.box.y - b.box.y)) {
    const y = item.box.y + item.box.height / 2;
    while (from < centres.length && centres[from].y < y - item.box.height) from++;
    for (let k = from; k < centres.length && centres[k].y <= y + item.box.height; k++) {
      if (Math.abs(centres[k].y - y) <= Math.min(item.box.height, centres[k].h) / 2) {
        matched++;
        break;
      }
    }
  }
  return matched >= ROW_MATCH_MIN && matched >= smaller.length * ROW_MATCH_SHARE;
}

/** True when enough lines of the smaller side share a stretch of height with a line of the other side. O(n log n). */
function sideBySide(left: readonly { box: OcrBox }[], right: readonly { box: OcrBox }[]): boolean {
  const smaller = left.length <= right.length ? left : right;
  const larger = (smaller === left ? right : left).map(item => item.box).sort((a, b) => a.y - b.y);
  const lowestBottom: number[] = [];
  for (const box of larger) lowestBottom.push(Math.max(lowestBottom[lowestBottom.length - 1] ?? -Infinity, box.y + box.height));
  let overlapping = 0;
  for (const { box } of smaller) {
    const bottom = box.y + box.height;
    let lo = 0;
    let hi = larger.length;
    while (lo < hi) {
      const mid = (lo + hi) >> 1;
      if (larger[mid].y < bottom) lo = mid + 1;
      else hi = mid;
    }
    if (lo > 0 && lowestBottom[lo - 1] > box.y) overlapping++;
  }
  return overlapping > 0 && overlapping >= smaller.length * SIDE_BY_SIDE_SHARE;
}

/**
 * Orders boxes for reading on a page that may have two columns. Boxes narrower than most of the
 * page are split at the widest empty vertical gutter (found by sorting their horizontal extents);
 * the start-side column is read first, top to bottom, and a box that spans the page comes in its
 * own place by height. Without a clear gutter, when the lines of the two sides do not overlap
 * vertically (they alternate down one column), or when the two sides sit on the same rows (a table
 * without rules), this is plain `readingOrder`: row by row. O(n log n).
 */
export function columnOrder<T extends { box: OcrBox }>(items: readonly T[], rightToLeft: boolean, pageWidth: number): T[] {
  const narrow = items.filter(item => item.box.width < pageWidth * SPANNING_RATIO);
  if (narrow.length < 4) return readingOrder(items, rightToLeft);
  const extents = narrow.map(item => [item.box.x, item.box.x + item.box.width] as const).sort((a, b) => a[0] - b[0]);
  let reach = extents[0][1];
  let gutter = -1;
  let widest = pageWidth * GUTTER_RATIO;
  for (let i = 1; i < extents.length; i++) {
    const gap = extents[i][0] - reach;
    if (gap > widest) {
      widest = gap;
      gutter = reach + gap / 2;
    }
    reach = Math.max(reach, extents[i][1]);
  }
  if (gutter < 0) return readingOrder(items, rightToLeft);
  const left = narrow.filter(item => item.box.x + item.box.width / 2 < gutter);
  const right = narrow.filter(item => item.box.x + item.box.width / 2 >= gutter);
  if (Math.min(left.length, right.length) < narrow.length * MIN_COLUMN_SHARE) return readingOrder(items, rightToLeft);
  if (!sideBySide(left, right) || onSameRows(left, right, pageWidth)) return readingOrder(items, rightToLeft);
  const first = rightToLeft ? right : left;
  const second = rightToLeft ? left : right;
  const narrowSet = new Set<T>(narrow);
  const spanning = items.filter(item => !narrowSet.has(item));
  const ordered: T[] = [];
  const byY = spanning.slice().sort((a, b) => a.box.y - b.box.y);
  const queueFirst = readingOrder(first, rightToLeft);
  const queueSecond = readingOrder(second, rightToLeft);
  let headFirst = 0;
  let headSecond = 0;
  let spanAt = 0;
  const topFrom = (list: readonly T[], at: number): number => {
    let y = Infinity;
    for (let i = at; i < list.length; i++) if (list[i].box.y < y) y = list[i].box.y;
    return y;
  };
  while (headFirst < queueFirst.length || headSecond < queueSecond.length || spanAt < byY.length) {
    const pendingSpan = byY[spanAt];
    const spanTop = pendingSpan ? pendingSpan.box.y : Infinity;
    if (pendingSpan && spanTop <= Math.min(topFrom(queueFirst, headFirst), topFrom(queueSecond, headSecond))) {
      ordered.push(pendingSpan);
      spanAt++;
      continue;
    }
    const nextSpan = pendingSpan ? pendingSpan.box.y : Infinity;
    const cut = (list: readonly T[], at: number): number => {
      for (let i = at; i < list.length; i++) if (list[i].box.y >= nextSpan) return i;
      return list.length;
    };
    const takeFirst = cut(queueFirst, headFirst);
    const takeSecond = cut(queueSecond, headSecond);
    ordered.push(...queueFirst.slice(headFirst, takeFirst), ...queueSecond.slice(headSecond, takeSecond));
    headFirst = takeFirst;
    headSecond = takeSecond;
  }
  return ordered;
}
