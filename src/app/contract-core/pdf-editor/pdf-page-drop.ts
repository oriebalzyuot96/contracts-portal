import { clampGroupDelta } from './pdf-arrange';
import { clampToPage } from './pdf-geometry';
import { PdfRect } from './models/geometry-pdf-rect.model';
import { PdfSize } from './models/geometry-pdf-size.model';
import type { PageBox } from './models/page-drop-page-box.model';
/**
 * The page a dragged field is over. Between two pages (the gap) and past the first or last page the
 * nearest one wins, so a drop never lands nowhere.
 */
export function pageAt(boxes: readonly PageBox[], x: number, y: number): number | null {
  let best: PageBox | null = null;
  let bestDistance = Infinity;
  for (const box of boxes) {
    const dx = Math.max(box.left - x, 0, x - (box.left + box.width));
    const dy = Math.max(box.top - y, 0, y - (box.top + box.height));
    const distance = Math.hypot(dx, dy);
    if (distance < bestDistance) {
      best = box;
      bestDistance = distance;
    }
  }
  return best?.page ?? null;
}

/**
 * CSS px per PDF point of a page on screen: its box over its size. Pages of any size or rotation
 * (pdf.js lays a turned page out turned, and fields use the turned page's points) map the same way.
 */
export function pageScale(box: PageBox, size: PdfSize | null, zoom: number): number {
  return size && size.width > 0 && box.width > 0 ? box.width / size.width : zoom;
}

/**
 * Where a field lands on `box` when the pointer is at (x, y) and it grabbed the field `grab` points
 * from its top-left corner: PDF points at scale 1, kept inside the page. `zoom` is the page's
 * scale on screen (see pageScale).
 */
export function dropRect(
  box: PageBox,
  size: PdfSize,
  zoom: number,
  x: number,
  y: number,
  grab: { x: number; y: number },
  pageSize: PdfSize | null
): PdfRect {
  const rect = {
    x: (x - box.left) / zoom - grab.x,
    y: (y - box.top) / zoom - grab.y,
    width: size.width,
    height: size.height,
  };
  return clampToPage(rect, pageSize);
}

/**
 * Where a dragged group lands on `box`: the field at `anchor` keeps the point it was grabbed at
 * under the pointer, the others keep their offsets from it, and the group stays inside the page
 * as one, so its layout survives the move.
 */
export function dropGroup(
  box: PageBox,
  rects: readonly PdfRect[],
  anchor: number,
  scale: number,
  x: number,
  y: number,
  grab: { x: number; y: number },
  pageSize: PdfSize | null
): PdfRect[] {
  const lead = rects[anchor];
  if (!lead) return [...rects];
  const delta = clampGroupDelta(
    rects,
    (x - box.left) / scale - grab.x - lead.x,
    (y - box.top) / scale - grab.y - lead.y,
    pageSize
  );
  return rects.map(rect => ({ ...rect, x: rect.x + delta.dx, y: rect.y + delta.dy }));
}

/** How fast the viewer scrolls (px per frame) when a drag nears its top or bottom edge. */
export function edgeScroll(y: number, top: number, bottom: number, zone = 56, max = 18): number {
  const depth = (distance: number): number => Math.ceil(Math.min(1, distance / zone) * max);
  if (y < top + zone) return -depth(top + zone - y);
  if (y > bottom - zone) return depth(y - (bottom - zone));
  return 0;
}
