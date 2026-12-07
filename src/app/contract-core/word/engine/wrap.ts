/**
 * Text wrapping around floating objects and frames (ECMA-376 Part 1, 20.4.2.16 to 20.4.2.20 and
 * 17.3.1.11): which parts of a line stay free beside the objects on a page.
 */

/** A page area text keeps away from. Coordinates are page pixels; distances are already applied. */
export interface Exclusion {
  left: number;
  right: number;
  top: number;
  bottom: number;
  /** bothSides, left, right, largest, or full for top-and-bottom wrapping. */
  side: string;
  /** Tight and through wrapping: the outline in page pixels, with the side distances to add. */
  poly?: { x: number; y: number }[];
  dl?: number;
  dr?: number;
}

/** Narrowest gap Word puts text into beside an object. */
const MIN_GAP = 24;

/** Horizontal extent of a closed polygon between two heights, or null when it does not reach them. */
function polySpan(pts: { x: number; y: number }[], y0: number, y1: number): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (let i = 0; i < pts.length; i++) {
    const a = pts[i];
    const b = pts[(i + 1) % pts.length];
    const top = Math.max(Math.min(a.y, b.y), y0);
    const bottom = Math.min(Math.max(a.y, b.y), y1);
    if (top > bottom) continue;
    for (const y of [top, bottom]) {
      const x = a.y === b.y ? Math.min(a.x, b.x) : a.x + ((y - a.y) * (b.x - a.x)) / (b.y - a.y);
      const x2 = a.y === b.y ? Math.max(a.x, b.x) : x;
      lo = Math.min(lo, x);
      hi = Math.max(hi, x2);
    }
  }
  return lo <= hi ? [lo, hi] : null;
}

/**
 * Free stretches of a line band [y, y + h] in a column at page x `x` of width `width`, in column
 * coordinates from the left, and how far to move the line down when nothing is free.
 */
export function freeSegments(list: Exclusion[], y: number, h: number, x: number, width: number): { segs: [number, number][]; skip: number } {
  const blocked: [number, number][] = [];
  let skip = 0;
  let lowest = Infinity;
  for (const e of list) {
    if (e.bottom <= y || e.top >= y + h) continue;
    let l = e.left;
    let r = e.right;
    if (e.poly) {
      const span = polySpan(e.poly, y, y + h);
      if (!span) continue;
      l = span[0] - (e.dl ?? 0);
      r = span[1] + (e.dr ?? 0);
    }
    l -= x;
    r -= x;
    if (r <= 0 || l >= width) continue;
    lowest = Math.min(lowest, e.bottom - y);
    if (e.side === 'full') {
      skip = Math.max(skip, e.bottom - y);
      continue;
    }
    const side = e.side === 'largest' ? (l >= width - r ? 'left' : 'right') : e.side;
    blocked.push(side === 'left' ? [l, width] : side === 'right' ? [0, r] : [l, r]);
  }
  if (skip) return { segs: [], skip };
  blocked.sort((a, b) => a[0] - b[0]);
  const segs: [number, number][] = [];
  let at = 0;
  for (const [l, r] of blocked) {
    if (l - at >= MIN_GAP) segs.push([at, l]);
    at = Math.max(at, r);
  }
  if (width - at >= MIN_GAP) segs.push([at, width]);
  return { segs, skip: segs.length ? 0 : Math.max(lowest, 1) };
}
