import type { OcrBox } from '../models/ocr-box.model';
import type { OcrEdgeHit } from '../models/ocr-edge-hit.model';
import type { OcrPoint } from '../models/ocr-point.model';

/**
 * The closest place on the border of `box` to `p`, from outside or inside the box.
 * Constant time.
 */
export function nearestEdge(box: OcrBox, p: OcrPoint): OcrEdgeHit {
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  const inside = p.x >= box.x && p.x <= right && p.y >= box.y && p.y <= bottom;
  if (!inside) {
    const point = { x: Math.min(Math.max(p.x, box.x), right), y: Math.min(Math.max(p.y, box.y), bottom) };
    return { distance: Math.hypot(p.x - point.x, p.y - point.y), point };
  }
  const gaps = [
    { distance: p.x - box.x, point: { x: box.x, y: p.y } },
    { distance: right - p.x, point: { x: right, y: p.y } },
    { distance: p.y - box.y, point: { x: p.x, y: box.y } },
    { distance: bottom - p.y, point: { x: p.x, y: bottom } },
  ];
  return gaps.reduce((best, gap) => (gap.distance < best.distance ? gap : best));
}
