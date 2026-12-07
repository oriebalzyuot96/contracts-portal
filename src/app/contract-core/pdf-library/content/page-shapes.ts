import type { Rect } from '../page';
import type { PageShape } from '../models/content-page-shape.model';
import type { PaintLook } from '../models/content-paint-look.model';
import type { Point } from '../models/content-point.model';
import type { ClassifiedPath } from '../models/content-classified-path.model';

const AXIS_SLACK = 0.5;
const WHITE = 'ffffff';
function distinct(points: readonly Point[]): Point[] {
  const out: Point[] = [];
  for (const p of points) {
    const last = out.at(-1);
    if (!last || Math.abs(last.x - p.x) > 0.01 || Math.abs(last.y - p.y) > 0.01) out.push(p);
  }
  const first = out[0];
  const last = out.at(-1);
  if (out.length > 1 && first && last && Math.abs(first.x - last.x) <= 0.01 && Math.abs(first.y - last.y) <= 0.01)
    out.pop();
  return out;
}

function boundsOf(points: readonly Point[]): Rect {
  const xs = points.map(p => p.x);
  const ys = points.map(p => p.y);
  const x = Math.min(...xs);
  const y = Math.min(...ys);
  return { x, y, width: Math.max(...xs) - x, height: Math.max(...ys) - y };
}
/**
 * Splits a painted path into axis-aligned rectangles and rules, which the Word copy can draw as
 * shapes and borders, and the rest, which it can only keep as a picture of that area. A path filled
 * with a pattern or gradient (a fill colour that cannot be told) is such a rest even when it is a
 * rectangle: no flat colour stands for it.
 */
export function classifyPath(
  subpaths: readonly (readonly Point[])[],
  fills: boolean,
  strokes: boolean,
  look: PaintLook
): ClassifiedPath {
  const shapes: PageShape[] = [];
  const complex: Rect[] = [];
  const fill = fills && look.fill && look.fill !== WHITE ? look.fill : null;
  const stroke = strokes ? look.stroke : null;
  const width = Math.max(0.25, look.width);
  for (const raw of subpaths) {
    const points = distinct(raw);
    if (points.length < 2) continue;
    const box = boundsOf(points);
    if (points.length === 2) {
      const straight = box.width <= AXIS_SLACK || box.height <= AXIS_SLACK;
      if (straight && stroke) shapes.push({ box, fill: null, stroke, strokeWidth: width, line: true });
      else if (!straight && (stroke || fill)) complex.push(box);
      continue;
    }
    if (fills && look.fill === null) {
      complex.push(box);
      continue;
    }
    const corners = points.length === 4 && points.every(p => {
      const onX = Math.abs(p.x - box.x) <= AXIS_SLACK || Math.abs(p.x - box.x - box.width) <= AXIS_SLACK;
      const onY = Math.abs(p.y - box.y) <= AXIS_SLACK || Math.abs(p.y - box.y - box.height) <= AXIS_SLACK;
      return onX && onY;
    });
    if (!fill && !stroke) {
      if (fills && !corners) complex.push(box);
      continue;
    }
    if (corners) shapes.push({ box, fill, stroke, strokeWidth: width, line: false });
    else complex.push(box);
  }
  return { shapes, complex };
}
