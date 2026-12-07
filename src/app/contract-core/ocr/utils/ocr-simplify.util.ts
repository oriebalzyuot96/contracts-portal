import type { OcrPoint } from '../models/ocr-point.model';

function distanceToSegment(p: OcrPoint, a: OcrPoint, b: OcrPoint): number {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = dx * dx + dy * dy;
  if (length === 0) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / length));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** Douglas-Peucker on an open polyline, with an explicit stack (no recursion). O(n log n) typical. */
function simplifyOpen(points: readonly OcrPoint[], epsilon: number): OcrPoint[] {
  const keep = new Uint8Array(points.length);
  keep[0] = 1;
  keep[points.length - 1] = 1;
  const stack: [number, number][] = [[0, points.length - 1]];
  while (stack.length) {
    const [from, to] = stack.pop() as [number, number];
    let worst = -1;
    let worstDistance = epsilon;
    for (let i = from + 1; i < to; i++) {
      const distance = distanceToSegment(points[i], points[from], points[to]);
      if (distance > worstDistance) {
        worst = i;
        worstDistance = distance;
      }
    }
    if (worst >= 0) {
      keep[worst] = 1;
      stack.push([from, worst], [worst, to]);
    }
  }
  return points.filter((_, index) => keep[index] === 1);
}

/** Simplifies a closed contour: split at the two points farthest apart, simplify each half. */
export function simplifyClosed(contour: readonly OcrPoint[], epsilon: number): OcrPoint[] {
  if (contour.length < 4) return contour.slice();
  let a = 0;
  let b = 0;
  let best = -1;
  const step = Math.max(1, Math.floor(contour.length / 200));
  for (let i = 0; i < contour.length; i += step) {
    for (let j = i + 1; j < contour.length; j += step) {
      const d = (contour[i].x - contour[j].x) ** 2 + (contour[i].y - contour[j].y) ** 2;
      if (d > best) {
        best = d;
        a = i;
        b = j;
      }
    }
  }
  if (a > b) [a, b] = [b, a];
  const first = simplifyOpen(contour.slice(a, b + 1), epsilon);
  const second = simplifyOpen([...contour.slice(b), ...contour.slice(0, a + 1)], epsilon);
  return [...first.slice(0, -1), ...second.slice(0, -1)];
}

/** Area of a polygon (shoelace), always positive. */
export function polygonArea(points: readonly OcrPoint[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    const q = points[(i + 1) % points.length];
    sum += p.x * q.y - q.x * p.y;
  }
  return Math.abs(sum) / 2;
}
