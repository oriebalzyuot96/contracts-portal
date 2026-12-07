import type { GridMetrics } from '../../models/page-grid-grid-metrics.model';
import type { GridLayout } from '../../models/page-grid-grid-layout.model';
import type { GridRect } from '../../models/page-grid-grid-rect.model';
import type { GridWindow } from '../../models/page-grid-grid-window.model';
/** The layout of `count` tiles in an area `viewportWidth` wide. */
export function layoutGrid(count: number, viewportWidth: number, metrics: GridMetrics): GridLayout {
  const step = metrics.tileWidth + metrics.gap;
  const inner = viewportWidth - metrics.padding * 2 + metrics.gap;
  const columns = Math.max(1, Math.floor(inner / step));
  const rows = count > 0 ? Math.ceil(count / columns) : 0;
  const totalHeight =
    rows > 0
      ? metrics.padding * 2 + rows * metrics.tileHeight + (rows - 1) * metrics.gap
      : metrics.padding * 2;
  return { ...metrics, count, columns, rows, totalHeight };
}

/** The tile of page `index`. */
export function tileRect(layout: GridLayout, index: number): GridRect {
  const column = index % layout.columns;
  const row = Math.floor(index / layout.columns);
  return {
    x: layout.padding + column * (layout.tileWidth + layout.gap),
    y: layout.padding + row * (layout.tileHeight + layout.gap),
    width: layout.tileWidth,
    height: layout.tileHeight,
  };
}

/** The tiles to draw for a scroll position, with `overscanRows` extra rows above and below. */
export function visibleWindow(
  layout: GridLayout,
  scrollTop: number,
  viewportHeight: number,
  overscanRows = 1
): GridWindow {
  if (layout.count === 0) return { first: 0, last: -1 };
  const rowStep = layout.tileHeight + layout.gap;
  const firstRow = Math.max(0, Math.floor((scrollTop - layout.padding) / rowStep) - overscanRows);
  const lastRow = Math.min(
    layout.rows - 1,
    Math.floor((scrollTop + viewportHeight - layout.padding) / rowStep) + overscanRows
  );
  return {
    first: Math.min(firstRow, layout.rows - 1) * layout.columns,
    last: Math.min(layout.count - 1, (lastRow + 1) * layout.columns - 1),
  };
}

/** The scroll position that brings tile `index` fully into view, or the current one when it already is. */
export function scrollToTile(
  layout: GridLayout,
  index: number,
  scrollTop: number,
  viewportHeight: number
): number {
  const tile = tileRect(layout, index);
  if (tile.y - layout.gap < scrollTop) return Math.max(0, tile.y - layout.padding);
  if (tile.y + tile.height + layout.gap > scrollTop + viewportHeight) {
    return tile.y + tile.height + layout.padding - viewportHeight;
  }
  return scrollTop;
}

/** Normalises a rectangle dragged from one corner to another. */
export function rectBetween(ax: number, ay: number, bx: number, by: number): GridRect {
  return {
    x: Math.min(ax, bx),
    y: Math.min(ay, by),
    width: Math.abs(ax - bx),
    height: Math.abs(ay - by),
  };
}

/** The tiles a rubber band touches (the gaps between tiles do not count), in page order. */
export function tilesInRect(layout: GridLayout, rect: GridRect): number[] {
  if (layout.count === 0 || rect.width < 0 || rect.height < 0) return [];
  const band = (from: number, to: number, size: number, max: number): number[] => {
    const step = size + layout.gap;
    const result: number[] = [];
    const start = Math.max(0, Math.floor((from - layout.padding - size) / step));
    const end = Math.min(max - 1, Math.floor((to - layout.padding) / step));
    for (let i = start; i <= end; i++) {
      const low = layout.padding + i * step;
      if (low <= to && low + size >= from) result.push(i);
    }
    return result;
  };
  const columns = band(rect.x, rect.x + rect.width, layout.tileWidth, layout.columns);
  const rows = band(rect.y, rect.y + rect.height, layout.tileHeight, layout.rows);
  const found: number[] = [];
  for (const row of rows) {
    for (const column of columns) {
      const index = row * layout.columns + column;
      if (index < layout.count) found.push(index);
    }
  }
  return found;
}

/** The tile under a point, or null on a gap or the empty space. */
export function tileAt(layout: GridLayout, x: number, y: number): number | null {
  const hit = tilesInRect(layout, { x, y, width: 0, height: 0 });
  return hit.length ? hit[0] : null;
}

/**
 * The gap, 0 to `count`, a dragged selection would land in at (x, y): before the tile when the
 * pointer is in the first half of it, after it in the second half.
 */
export function dropIndex(layout: GridLayout, x: number, y: number): number {
  if (layout.count === 0) return 0;
  const rowStep = layout.tileHeight + layout.gap;
  const columnStep = layout.tileWidth + layout.gap;
  const row = Math.min(
    layout.rows - 1,
    Math.max(0, Math.floor((y - layout.padding + layout.gap / 2) / rowStep))
  );
  const offset = x - layout.padding;
  const column = Math.min(layout.columns - 1, Math.max(0, Math.floor(offset / columnStep)));
  const after = offset - column * columnStep > layout.tileWidth / 2 ? 1 : 0;
  return Math.min(layout.count, row * layout.columns + column + after);
}

/** The insertion marker for a gap: a thin bar before tile `gap`, or after the last tile. */
export function markerRect(layout: GridLayout, gap: number, width = 4): GridRect {
  if (layout.count === 0) {
    return { x: layout.padding, y: layout.padding, width, height: layout.tileHeight };
  }
  const atEnd = gap >= layout.count;
  const tile = tileRect(layout, atEnd ? layout.count - 1 : gap);
  const edge = atEnd ? tile.x + tile.width + layout.gap / 2 : tile.x - layout.gap / 2;
  return { x: edge - width / 2, y: tile.y, width, height: tile.height };
}

/** A pointer x measured from the left, as an offset from the inline start (mirrored in right-to-left). */
export function inlineX(clientX: number, left: number, areaWidth: number, rtl: boolean): number {
  const fromLeft = clientX - left;
  return rtl ? areaWidth - fromLeft : fromLeft;
}
