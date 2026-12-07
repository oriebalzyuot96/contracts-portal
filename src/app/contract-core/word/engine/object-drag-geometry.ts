/** The geometry of object dragging, free of the page: covered boxes, staying on the page, snapping turns and resizing a turned box. */
import { ObjectRef } from './editor';
import { ObjectBox, SNAP } from './object-tools';
import { normal, Rect, turnedSize, turnPoint } from './xform';

export const deg = (a: number) => (a * 180) / Math.PI;

export type Mover = { r: ObjectRef; b: ObjectBox };

export interface Reach {
  left: number;
  top: number;
  right: number;
  bottom: number;
}

export const clamp = (v: number, lo: number, hi: number) =>
  Math.min(Math.max(v, lo), Math.max(lo, hi));

/** The box a turned object covers on its page. */
export function cover(b: Rect, rot: number): Reach {
  const s = turnedSize(b.w, b.h, rot);
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  return { left: cx - s.w / 2, top: cy - s.h / 2, right: cx + s.w / 2, bottom: cy + s.h / 2 };
}

export const fits = (r: Rect, rot: number, size: { w: number; h: number }) => {
  const c = cover(r, rot);
  return c.left >= -0.5 && c.top >= -0.5 && c.right <= size.w + 0.5 && c.bottom <= size.h + 0.5;
};

/**
 * Stops a corner drag at the page edge: the largest step from the starting box toward `r` that
 * stays on the page. Both boxes share the fixed corner and the ratio, so every step does too. An
 * object that already reached past the page is left free.
 */
export function keepResizeOnPage(
  r: Rect,
  from: Rect,
  rot: number,
  size: { w: number; h: number }
): Rect {
  if (fits(r, rot, size) || !fits(from, rot, size)) return r;
  const at = (k: number): Rect => ({
    x: from.x + (r.x - from.x) * k,
    y: from.y + (r.y - from.y) * k,
    w: from.w + (r.w - from.w) * k,
    h: from.h + (r.h - from.h) * k,
  });
  let lo = 0;
  let hi = 1;
  for (let i = 0; i < 16; i++) {
    const mid = (lo + hi) / 2;
    if (fits(at(mid), rot, size)) lo = mid;
    else hi = mid;
  }
  return at(lo);
}

export function turnTo(rot: number, snap: boolean): number {
  return normal(snap ? Math.round(rot / SNAP) * SNAP : Math.round(rot));
}

/**
 * Resizes a box turned by `rot` from one corner or side handle (n, s, e, w letters) by a pointer
 * move of (dx, dy), keeping the opposite corner or side where it is on the page. A side handle
 * changes one dimension only and ignores `ratio`.
 */
export function resizeTurned(
  b: Rect,
  rot: number,
  corner: string,
  dx: number,
  dy: number,
  ratio: number | null
): Rect {
  const a = (-rot * Math.PI) / 180;
  const lx = dx * Math.cos(a) - dy * Math.sin(a);
  const ly = dx * Math.sin(a) + dy * Math.cos(a);
  const east = corner.includes('e');
  const south = corner.includes('s');
  const across = east || corner.includes('w');
  const down = south || corner.includes('n');
  const keep = across && down ? ratio : null;
  const w = across ? Math.max(16, b.w + (east ? lx : -lx)) : b.w;
  const h = keep ? w / keep : down ? Math.max(8, b.h + (south ? ly : -ly)) : b.h;
  const sx = across ? (east ? -1 : 1) : 0;
  const sy = down ? (south ? -1 : 1) : 0;
  const cx = b.x + b.w / 2;
  const cy = b.y + b.h / 2;
  const fixed = turnPoint(cx + (sx * b.w) / 2, cy + (sy * b.h) / 2, cx, cy, rot);
  const off = turnPoint((sx * w) / 2, (sy * h) / 2, 0, 0, rot);
  const nx = fixed.x - off.x;
  const ny = fixed.y - off.y;
  return { x: nx - w / 2, y: ny - h / 2, w, h };
}
