/** Points, quads and rectangles in PDF user space, and the tests the extractor and redactor share. */
import type { Point, Quad } from '../types/content-geometry.types';
import { multiply, type Matrix } from '../graphics';
import type { Rect } from '../page';

export { multiply };
export type { Matrix, Rect };
export type { Point, Quad } from '../types/content-geometry.types';

export function apply(m: Matrix, x: number, y: number): Point {
  return { x: m[0] * x + m[2] * y + m[4], y: m[1] * x + m[3] * y + m[5] };
}

export function invert(m: Matrix): Matrix | null {
  const [a, b, c, d, e, f] = m;
  const det = a * d - b * c;
  if (!Number.isFinite(det) || Math.abs(det) < 1e-12) return null;
  return [d / det, -b / det, -c / det, a / det, (c * f - d * e) / det, (b * e - a * f) / det];
}

/** The quad of the box `[x1,y1]-[x2,y2]` of some space mapped by `m`. */
export function boxQuad(m: Matrix, x1: number, y1: number, x2: number, y2: number): Quad {
  return [apply(m, x1, y1), apply(m, x2, y1), apply(m, x2, y2), apply(m, x1, y2)];
}

export function quadBounds(points: readonly Point[]): Rect {
  let minX = Infinity;
  let minY = Infinity;
  let maxX = -Infinity;
  let maxY = -Infinity;
  for (const p of points) {
    if (p.x < minX) minX = p.x;
    if (p.y < minY) minY = p.y;
    if (p.x > maxX) maxX = p.x;
    if (p.y > maxY) maxY = p.y;
  }
  if (minX > maxX) return { x: 0, y: 0, width: 0, height: 0 };
  return { x: minX, y: minY, width: maxX - minX, height: maxY - minY };
}

export function normalizeRect(rect: Rect): Rect {
  const x = Math.min(rect.x, rect.x + rect.width);
  const y = Math.min(rect.y, rect.y + rect.height);
  return { x, y, width: Math.abs(rect.width), height: Math.abs(rect.height) };
}

export function rectQuad(rect: Rect): Quad {
  const { x, y, width, height } = rect;
  return [
    { x, y },
    { x: x + width, y },
    { x: x + width, y: y + height },
    { x, y: y + height },
  ];
}

export function rectsIntersect(a: Rect, b: Rect, epsilon = 0): boolean {
  return (
    a.x < b.x + b.width - epsilon &&
    b.x < a.x + a.width - epsilon &&
    a.y < b.y + b.height - epsilon &&
    b.y < a.y + a.height - epsilon
  );
}

export function pointInRect(p: Point, r: Rect): boolean {
  return p.x >= r.x && p.x <= r.x + r.width && p.y >= r.y && p.y <= r.y + r.height;
}

export function rectContainsRect(outer: Rect, inner: Rect, epsilon = 1e-6): boolean {
  return (
    inner.x >= outer.x - epsilon &&
    inner.y >= outer.y - epsilon &&
    inner.x + inner.width <= outer.x + outer.width + epsilon &&
    inner.y + inner.height <= outer.y + outer.height + epsilon
  );
}

function project(points: readonly Point[], ax: number, ay: number): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const p of points) {
    const v = p.x * ax + p.y * ay;
    if (v < min) min = v;
    if (v > max) max = v;
  }
  return [min, max];
}

/**
 * Whether two convex polygons overlap by more than `epsilon` along every separating axis
 * (touching edges do not count).
 */
export function convexIntersect(a: readonly Point[], b: readonly Point[], epsilon = 0.01): boolean {
  for (const poly of [a, b]) {
    for (let i = 0; i < poly.length; i++) {
      const p = poly[i];
      const q = poly[(i + 1) % poly.length];
      let ax = q.y - p.y;
      let ay = p.x - q.x;
      const len = Math.hypot(ax, ay);
      if (len < 1e-12) continue;
      ax /= len;
      ay /= len;
      const [minA, maxA] = project(a, ax, ay);
      const [minB, maxB] = project(b, ax, ay);
      if (maxA - epsilon <= minB || maxB - epsilon <= minA) return false;
    }
  }
  return true;
}

export function quadIntersectsRect(quad: readonly Point[], rect: Rect, epsilon = 0.01): boolean {
  const bounds = quadBounds(quad);
  if (!rectsIntersect(bounds, rect, -1e-9) && !(bounds.width === 0 || bounds.height === 0))
    return false;
  if (bounds.width === 0 && bounds.height === 0) return pointInRect(bounds, rect);
  if (bounds.width === 0 || bounds.height === 0)
    return rectsIntersect(
      { ...bounds, width: bounds.width || 1e-6, height: bounds.height || 1e-6 },
      rect
    );
  return convexIntersect(quad, rectQuad(rect), epsilon);
}

export function quadInsideRect(quad: readonly Point[], rect: Rect, epsilon = 1e-6): boolean {
  return quad.every(
    p =>
      p.x >= rect.x - epsilon &&
      p.x <= rect.x + rect.width + epsilon &&
      p.y >= rect.y - epsilon &&
      p.y <= rect.y + rect.height + epsilon
  );
}

/** The page-space-to-view matrix: the crop box's top-left becomes the origin, y grows down, /Rotate applied. */
export function viewMatrix(box: Rect, rotate: number): Matrix {
  const r = (((Math.round(rotate / 90) * 90) % 360) + 360) % 360;
  const { x, y, width, height } = box;
  switch (r) {
    case 90:
      return [0, 1, 1, 0, -y, -x];
    case 180:
      return [-1, 0, 0, 1, x + width, -y];
    case 270:
      return [0, -1, -1, 0, y + height, x + width];
    default:
      return [1, 0, 0, -1, -x, y + height];
  }
}
