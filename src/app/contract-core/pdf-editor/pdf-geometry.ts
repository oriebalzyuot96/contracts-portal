import type { FieldInterfaceNew } from '@contract-core/pdf-shared/models/field.model';
import type { PdfRect } from './models/geometry-pdf-rect.model';
import type { PdfSize } from './models/geometry-pdf-size.model';
import { PAGE_MARGIN, FIELD_GAP } from './constants/geometry.constants';

const RING_STEP = 10;
const RING_COUNT = 60;
const MAX_SCAN_CELLS = 6000;

const isFiniteRect = (r: PdfRect): boolean =>
  Number.isFinite(r.x) &&
  Number.isFinite(r.y) &&
  Number.isFinite(r.width) &&
  Number.isFinite(r.height);

const isUsablePage = (page: PdfSize | null): page is PdfSize =>
  !!page && Number.isFinite(page.width) && Number.isFinite(page.height);

export const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(min, value), Math.max(min, max));

export function rectOf(field: FieldInterfaceNew): PdfRect {
  return {
    x: field.position?.x ?? 0,
    y: field.position?.y ?? 0,
    width: field.size?.width > 0 ? field.size.width : 120,
    height: field.size?.height > 0 ? field.size.height : 60,
  };
}

export function overlaps(a: PdfRect, b: PdfRect, gap = 0): boolean {
  return (
    a.x < b.x + b.width + gap &&
    a.x + a.width + gap > b.x &&
    a.y < b.y + b.height + gap &&
    a.y + a.height + gap > b.y
  );
}

export function clampToPage(rect: PdfRect, page: PdfSize | null): PdfRect {
  if (!page || !Number.isFinite(page.width) || !Number.isFinite(page.height)) return rect;
  return {
    ...rect,
    x: clamp(rect.x, PAGE_MARGIN, page.width - rect.width - PAGE_MARGIN),
    y: clamp(rect.y, PAGE_MARGIN, page.height - rect.height - PAGE_MARGIN),
  };
}

/**
 * The nearest spot where `rect` covers no other field: rings around it first, then a scan of
 * the page. When the page is full the rect stays where it was asked to go.
 */
export function findFreeSpot(
  rect: PdfRect,
  others: readonly PdfRect[],
  page: PdfSize | null
): PdfRect {
  return searchFreeSpot(rect, others, page) ?? clampToPage(rect, page);
}

/** Like {@link findFreeSpot}, but null when the page is full instead of the overlapping start. */
export function findFreeSpotStrict(
  rect: PdfRect,
  others: readonly PdfRect[],
  page: PdfSize | null
): PdfRect | null {
  return searchFreeSpot(rect, others, page);
}

function searchFreeSpot(
  rect: PdfRect,
  others: readonly PdfRect[],
  page: PdfSize | null
): PdfRect | null {
  const start = clampToPage(rect, page);
  if (!isFiniteRect(start)) return start;
  const free = (r: PdfRect): boolean => others.every(o => !overlaps(r, o, FIELD_GAP));
  if (free(start)) return start;

  for (let ring = 1; ring <= RING_COUNT; ring++) {
    const d = ring * RING_STEP;
    const candidates: Array<[number, number]> = [
      [0, d],
      [0, -d],
      [d, 0],
      [-d, 0],
      [d, d],
      [-d, d],
      [d, -d],
      [-d, -d],
    ];
    for (const [dx, dy] of candidates) {
      const next = clampToPage({ ...start, x: start.x + dx, y: start.y + dy }, page);
      if (free(next)) return next;
    }
  }
  if (!isUsablePage(page) || !isFiniteRect(rect)) return start;

  let best: PdfRect | null = null;
  let bestDistance = Infinity;
  const maxY = page.height - rect.height - PAGE_MARGIN;
  const maxX = page.width - rect.width - PAGE_MARGIN;
  const columns = Math.max(0, Math.floor((maxX - PAGE_MARGIN) / RING_STEP) + 1);
  const rows = Math.max(0, Math.floor((maxY - PAGE_MARGIN) / RING_STEP) + 1);
  const stride = Math.max(1, Math.ceil(Math.sqrt((columns * rows) / MAX_SCAN_CELLS)));
  const step = RING_STEP * stride;
  for (let y = PAGE_MARGIN; y <= maxY; y += step) {
    for (let x = PAGE_MARGIN; x <= maxX; x += step) {
      const candidate = { ...rect, x, y };
      const distance = Math.hypot(x - start.x, y - start.y);
      if (distance < bestDistance && free(candidate)) {
        best = candidate;
        bestDistance = distance;
      }
    }
  }
  return best;
}

/** Snaps a moving rect to the edges and centres of the other fields within `threshold`. */
export function snap(
  moving: PdfRect,
  others: readonly PdfRect[],
  threshold: number
): { x: number; y: number } {
  const xs: number[] = [];
  const ys: number[] = [];
  for (const r of others) {
    xs.push(r.x, r.x + r.width / 2, r.x + r.width);
    ys.push(r.y, r.y + r.height / 2, r.y + r.height);
  }
  const best = (edges: number[], targets: number[]): number => {
    let offset = 0;
    let closest = threshold;
    for (const edge of edges) {
      for (const target of targets) {
        const distance = Math.abs(target - edge);
        if (distance <= closest) {
          closest = distance;
          offset = target - edge;
        }
      }
    }
    return offset;
  };
  return {
    x: moving.x + best([moving.x, moving.x + moving.width / 2, moving.x + moving.width], xs),
    y: moving.y + best([moving.y, moving.y + moving.height / 2, moving.y + moving.height], ys),
  };
}

/** The largest uniform scale from the top-left corner that stays clear of `others`. */
export function limitScale(rect: PdfRect, ratio: number, others: readonly PdfRect[]): number {
  let limited = ratio;
  for (const other of others) {
    const grown = { ...rect, width: rect.width * limited, height: rect.height * limited };
    if (!overlaps(grown, other, FIELD_GAP)) continue;
    const toRight = (other.x - FIELD_GAP - rect.x) / rect.width;
    const toBottom = (other.y - FIELD_GAP - rect.y) / rect.height;
    const room = Math.max(toRight, toBottom);
    if (room > 0) limited = Math.min(limited, room);
  }
  return limited;
}

/**
 * Stops the sides moved by a handle drag, `start` to `next`, a gap short of `others`. A side only
 * stops at a field it moved towards; one that already overlapped `start` is left alone.
 */
export function limitEdges(start: PdfRect, next: PdfRect, others: readonly PdfRect[]): PdfRect {
  const startRight = start.x + start.width;
  const startBottom = start.y + start.height;
  let left = next.x;
  let top = next.y;
  let right = next.x + next.width;
  let bottom = next.y + next.height;
  for (const other of others) {
    if (overlaps(start, other, FIELD_GAP)) continue;
    const current = { x: left, y: top, width: right - left, height: bottom - top };
    if (!overlaps(current, other, FIELD_GAP)) continue;
    const otherRight = other.x + other.width;
    const otherBottom = other.y + other.height;
    const toRight = other.x - FIELD_GAP >= startRight;
    const toLeft = otherRight + FIELD_GAP <= start.x;
    const below = other.y - FIELD_GAP >= startBottom;
    const above = otherBottom + FIELD_GAP <= start.y;
    if (toRight) right = Math.min(right, other.x - FIELD_GAP);
    else if (toLeft) left = Math.max(left, otherRight + FIELD_GAP);
    else if (below) bottom = Math.min(bottom, other.y - FIELD_GAP);
    else if (above) top = Math.max(top, otherBottom + FIELD_GAP);
  }
  return { x: left, y: top, width: right - left, height: bottom - top };
}
