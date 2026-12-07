import type { PageEdit } from '../../types/page-ops-page-edit.types';

/** The page order after the pages in `selected` are dropped into gap `gap` (0 to `count`): old page numbers, new order. */
export function orderAfterDrop(
  count: number,
  selected: ReadonlySet<number>,
  gap: number
): number[] {
  const moving = [...selected].filter(page => page >= 0 && page < count).sort((a, b) => a - b);
  const staying = Array.from({ length: count }, (_, i) => i).filter(page => !selected.has(page));
  const before = moving.filter(page => page < gap).length;
  const at = Math.min(staying.length, Math.max(0, gap - before));
  return [...staying.slice(0, at), ...moving, ...staying.slice(at)];
}

/** Whether a drop would change anything. */
export function dropMoves(order: readonly number[]): boolean {
  return order.some((page, index) => page !== index);
}

/**
 * The single-page moves that turn the current order into `order`, one per chosen page that has to
 * travel: pages going later are placed last one first, then pages going earlier first one first,
 * so no move disturbs a page still to be placed.
 */
export function movesForOrder(order: readonly number[], selected: ReadonlySet<number>): PageEdit[] {
  const current = order.map((_, index) => index);
  const chosen = [...selected].filter(page => page >= 0 && page < order.length);
  const target = (page: number): number => order.indexOf(page);
  const later = chosen.filter(page => target(page) > page).sort((a, b) => b - a);
  const earlier = chosen.filter(page => target(page) < page).sort((a, b) => a - b);
  const moves: PageEdit[] = [];
  for (const page of [...later, ...earlier]) {
    const from = current.indexOf(page);
    const to = target(page);
    if (from === to) continue;
    moves.push({ kind: 'move', page: from, to });
    current.splice(from, 1);
    current.splice(to, 0, page);
  }
  return moves;
}

/** Where the dropped pages stand afterwards. */
export function pagesAfterDrop(
  order: readonly number[],
  selected: ReadonlySet<number>
): Set<number> {
  const result = new Set<number>();
  order.forEach((page, index) => selected.has(page) && result.add(index));
  return result;
}

/** A copy after each chosen page, last first so earlier page numbers stay right. */
export function duplicateEdits(selected: readonly number[]): PageEdit[] {
  return [...selected].sort((a, b) => b - a).map(page => ({ kind: 'duplicate', page }));
}

/** Where the copies stand after `duplicateEdits`. */
export function pagesAfterDuplicate(selected: readonly number[]): Set<number> {
  return new Set([...selected].sort((a, b) => a - b).map((page, i) => page + i + 1));
}

/**
 * The pages removed, last first. Selecting every page is allowed: the last removal replaces the
 * remaining page with a blank so the file is never empty.
 */
export function deleteEdits(selected: readonly number[], count: number): PageEdit[] | null {
  const pages = [...new Set(selected)]
    .filter(page => Number.isInteger(page) && page >= 0 && page < count)
    .sort((a, b) => b - a);
  if (!pages.length || count < 1) return null;
  if (pages.length >= count) {
    return Array.from({ length: count }, (_, i) => ({
      kind: 'delete' as const,
      page: count - 1 - i,
    }));
  }
  return pages.map(page => ({ kind: 'delete', page }));
}

/** One turn of all the chosen pages. */
export function rotateSelectedEdit(
  selected: readonly number[],
  degrees: 90 | -90 | 180
): PageEdit | null {
  const pages = [...selected].sort((a, b) => a - b);
  return pages.length ? { kind: 'rotate', page: pages[0], degrees, pages } : null;
}

/** The pages (0-based) as the range text people type, like "1-3, 5": runs joined, 1-based. */
export function pageRangeText(pages: readonly number[]): string {
  const sorted = [...new Set(pages)].sort((a, b) => a - b);
  const parts: string[] = [];
  for (let i = 0; i < sorted.length; ) {
    let end = i;
    while (end + 1 < sorted.length && sorted[end + 1] === sorted[end] + 1) end++;
    parts.push(end > i ? `${sorted[i] + 1}-${sorted[end] + 1}` : `${sorted[i] + 1}`);
    i = end + 1;
  }
  return parts.join(', ');
}
