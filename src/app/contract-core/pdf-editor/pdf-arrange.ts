import { clamp, clampToPage, findFreeSpot, overlaps } from './pdf-geometry';
import { FIELD_GAP, PAGE_MARGIN } from './constants/geometry.constants';
import { PdfRect } from './models/geometry-pdf-rect.model';
import { PdfSize } from './models/geometry-pdf-size.model';
import { AlignMode } from './enums/align-mode.enum';
import { DistributeAxis } from './enums/distribute-axis.enum';
import type { Placed } from './models/arrange-placed.model';
export { DistributeAxis };
export { AlignMode };

/** The tightest spacing distribute uses, clear of the gap fields keep between each other. */
const MIN_DISTRIBUTE_GAP = FIELD_GAP + 2;
export function boundsOf(rects: readonly PdfRect[]): PdfRect {
  const left = Math.min(...rects.map(r => r.x));
  const top = Math.min(...rects.map(r => r.y));
  const right = Math.max(...rects.map(r => r.x + r.width));
  const bottom = Math.max(...rects.map(r => r.y + r.height));
  return { x: left, y: top, width: right - left, height: bottom - top };
}

/**
 * Where each field goes when the selection is lined up. Fields are aligned page by page, to the
 * edge or centre line of the fields selected on that page; a page with one selected field is left
 * alone. Only the changed positions are returned.
 */
export function alignFields(
  items: readonly Placed[],
  mode: AlignMode
): Map<string, { x: number; y: number }> {
  const result = new Map<string, { x: number; y: number }>();
  const pages = new Map<number, Placed[]>();
  for (const item of items) pages.set(item.page, [...(pages.get(item.page) ?? []), item]);

  for (const group of pages.values()) {
    if (group.length < 2) continue;
    const box = boundsOf(group.map(item => item.rect));
    for (const { id, rect } of group) {
      let { x, y } = rect;
      if (mode === 'left') x = box.x;
      else if (mode === 'right') x = box.x + box.width - rect.width;
      else if (mode === 'center') x = box.x + (box.width - rect.width) / 2;
      else if (mode === 'top') y = box.y;
      else if (mode === 'bottom') y = box.y + box.height - rect.height;
      else y = box.y + (box.height - rect.height) / 2;
      if (x !== rect.x || y !== rect.y) result.set(id, { x, y });
    }
  }
  return result;
}

/**
 * Equal gaps between the selected fields along one axis, page by page. The first and last field
 * stay where they are and the ones between are spread out; a page needs three selected fields.
 */
export function distributeFields(
  items: readonly Placed[],
  axis: DistributeAxis
): Map<string, { x: number; y: number }> {
  const result = new Map<string, { x: number; y: number }>();
  const pages = new Map<number, Placed[]>();
  for (const item of items) pages.set(item.page, [...(pages.get(item.page) ?? []), item]);
  const start = (r: PdfRect): number => (axis === 'horizontal' ? r.x : r.y);
  const length = (r: PdfRect): number => (axis === 'horizontal' ? r.width : r.height);

  for (const group of pages.values()) {
    if (group.length < 3) continue;
    const sorted = [...group].sort((a, b) => start(a.rect) - start(b.rect));
    const first = sorted[0].rect;
    const last = sorted[sorted.length - 1].rect;
    const span = start(last) + length(last) - start(first);
    const used = sorted.reduce((sum, item) => sum + length(item.rect), 0);
    const even = (span - used) / (sorted.length - 1);
    // Fields that overlap leave no room between the ends; they are laid out with the smallest gap
    // from the first one instead, and the last moves along with the rest.
    const crowded = even < MIN_DISTRIBUTE_GAP;
    const gap = crowded ? MIN_DISTRIBUTE_GAP : even;
    let cursor = start(first) + length(first) + gap;
    for (const { id, rect } of crowded ? sorted.slice(1) : sorted.slice(1, -1)) {
      const at = Math.round(cursor * 100) / 100;
      if (Math.abs(at - start(rect)) > 0.01) {
        result.set(id, axis === 'horizontal' ? { x: at, y: rect.y } : { x: rect.x, y: at });
      }
      cursor += length(rect) + gap;
    }
  }
  return result;
}

/**
 * How far a group of fields can move by (dx, dy) and still stay inside the page: the whole group
 * stops at the edge together, so the fields keep their places relative to each other.
 */
export function clampGroupDelta(
  rects: readonly PdfRect[],
  dx: number,
  dy: number,
  page: PdfSize | null
): { dx: number; dy: number } {
  if (!page || !rects.length) return { dx, dy };
  const box = boundsOf(rects);
  return {
    dx: clamp(box.x + dx, PAGE_MARGIN, page.width - box.width - PAGE_MARGIN) - box.x,
    dy: clamp(box.y + dy, PAGE_MARGIN, page.height - box.height - PAGE_MARGIN) - box.y,
  };
}

/**
 * How far a selected group moves for an arrow key: kept inside the page, and not at all when any
 * field would land on one that is not selected, the way a single field refuses the step.
 */
export function nudgeGroupDelta(
  rects: readonly PdfRect[],
  others: readonly PdfRect[],
  dx: number,
  dy: number,
  page: PdfSize | null
): { dx: number; dy: number } {
  const delta = clampGroupDelta(rects, dx, dy, page);
  const blocked = rects.some(rect =>
    others.some(other => overlaps({ ...rect, x: rect.x + delta.dx, y: rect.y + delta.dy }, other))
  );
  return blocked ? { dx: 0, dy: 0 } : delta;
}

/** The axis distribute spreads along, so crowded fields step past each other on that axis. */
export function distributeAxisFor(axis: DistributeAxis): 'x' | 'y' {
  return axis === 'horizontal' ? 'x' : 'y';
}

/** The axis a line-up leaves free: fields lined up on a vertical edge stack downwards, and so on. */
export function stackAxisFor(mode: AlignMode): 'x' | 'y' {
  return mode === 'left' || mode === 'center' || mode === 'right' ? 'y' : 'x';
}

/**
 * Final spots for fields that move together, so none lands on a field that stays or on another
 * that moves. With `stack`, a field that meets one placed before it steps past it along that axis,
 * which keeps a line-up on its edge; whatever is still blocked goes to the nearest free spot, as a
 * dropped field does. `fixed` fields keep their target.
 */
export function settleMoves(
  targets: readonly Placed[],
  othersOn: (page: number) => readonly PdfRect[],
  pageSize: (page: number) => PdfSize | null,
  stack?: 'x' | 'y',
  fixed: (id: string) => boolean = () => false
): Map<string, { x: number; y: number }> {
  const result = new Map<string, { x: number; y: number }>();
  const placed = new Map<number, PdfRect[]>();
  const along = (r: PdfRect): number => (stack === 'x' ? r.x : r.y);
  const across = (r: PdfRect): number => (stack === 'x' ? r.y : r.x);
  const ordered = [...targets].sort(
    (a, b) => a.page - b.page || along(a.rect) - along(b.rect) || across(a.rect) - across(b.rect)
  );
  for (const { id, page, rect: target } of ordered) {
    const moved = placed.get(page) ?? [];
    const others = othersOn(page);
    let rect = { ...target };
    if (!fixed(id)) {
      const size = pageSize(page);
      if (stack) {
        // Fields that stay block the line too, so a field steps past them and keeps its edge.
        const inLine = [...moved, ...others];
        for (let step = 0; step <= inLine.length; step++) {
          const blockers = inLine.filter(other => overlaps(rect, other, FIELD_GAP));
          if (!blockers.length) break;
          rect =
            stack === 'y'
              ? { ...rect, y: Math.max(...blockers.map(b => b.y + b.height)) + FIELD_GAP + 1 }
              : { ...rect, x: Math.max(...blockers.map(b => b.x + b.width)) + FIELD_GAP + 1 };
        }
        const offPage =
          !!size &&
          (rect.x + rect.width > size.width - PAGE_MARGIN ||
            rect.y + rect.height > size.height - PAGE_MARGIN);
        if (offPage) rect = { ...target };
      }
      rect = clampToPage(rect, size);
      const all = [...others, ...moved];
      if (all.some(other => overlaps(rect, other, FIELD_GAP))) rect = findFreeSpot(rect, all, size);
    }
    placed.set(page, [...moved, rect]);
    result.set(id, { x: rect.x, y: rect.y });
  }
  return result;
}

/** Locking a mixed selection locks all of it; only a fully locked one is unlocked. */
export function lockTarget(locked: readonly boolean[]): boolean {
  return locked.some(value => !value);
}

/**
 * New sizes when the selection takes the width or height of one field (`refId`, the one the menu
 * opened on), page by page. A field never goes below its own minimum; only changed sizes return.
 */
export function matchSizes(
  items: readonly Placed[],
  refId: string,
  dimension: 'width' | 'height',
  minimum: (id: string) => { width: number; height: number } = () => ({ width: 0, height: 0 })
): Map<string, { width: number; height: number }> {
  const result = new Map<string, { width: number; height: number }>();
  const ref = items.find(item => item.id === refId);
  if (!ref) return result;
  for (const { id, rect } of items) {
    if (id === refId) continue;
    const min = minimum(id);
    const width = dimension === 'width' ? Math.max(min.width, ref.rect.width) : rect.width;
    const height = dimension === 'height' ? Math.max(min.height, ref.rect.height) : rect.height;
    if (Math.abs(width - rect.width) > 0.01 || Math.abs(height - rect.height) > 0.01)
      result.set(id, { width, height });
  }
  return result;
}
