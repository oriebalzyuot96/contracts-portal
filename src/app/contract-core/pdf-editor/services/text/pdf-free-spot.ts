import type { PdfRect } from '../../models/geometry-pdf-rect.model';
import type { PdfSize } from '../../models/geometry-pdf-size.model';

const EDGE = 8;

function overlaps(a: PdfRect, b: PdfRect): boolean {
  return a.x < b.x + b.width && b.x < a.x + a.width && a.y < b.y + b.height && b.y < a.y + a.height;
}

/**
 * Where an object of `width` × `height` goes on a page: the preferred spot when nothing is there,
 * else the first clear spot found going down the page and then along it in steps of `step`, kept
 * inside the page. Null when the page has no clear spot of that size.
 */
export function freeSpot(
  page: PdfSize,
  width: number,
  height: number,
  preferred: { x: number; y: number },
  taken: readonly PdfRect[],
  step: number
): { x: number; y: number } | null {
  const maxX = page.width - width - EDGE;
  const maxY = page.height - height - EDGE;
  const clear = (x: number, y: number): boolean =>
    !taken.some(rect => overlaps({ x, y, width, height }, rect));
  const x0 = Math.min(Math.max(EDGE, preferred.x), Math.max(EDGE, maxX));
  const y0 = Math.min(Math.max(EDGE, preferred.y), Math.max(EDGE, maxY));
  if (clear(x0, y0)) return { x: x0, y: y0 };
  for (let x = EDGE; x <= Math.max(EDGE, maxX); x += step) {
    for (let y = EDGE; y <= Math.max(EDGE, maxY); y += step) {
      if (clear(x, y)) return { x, y };
    }
  }
  return null;
}
