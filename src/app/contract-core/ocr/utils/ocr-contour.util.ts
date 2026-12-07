import type { OcrInkMask } from '../models/ocr-ink-mask.model';
import type { OcrPoint } from '../models/ocr-point.model';

/** The eight neighbours, clockwise from west. */
const STEPS: readonly (readonly [number, number])[] = [
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
];

/**
 * Outer boundary of the blob containing `start`, as an ordered list of pixels (Moore neighbour
 * tracing with Jacob's stopping rule). Linear in the boundary length; `limit` caps runaway tracing.
 */
export function traceContour(mask: OcrInkMask, start: OcrPoint, limit = 4_000_000): OcrPoint[] {
  const { width, height, data } = mask;
  const on = (x: number, y: number) => x >= 0 && y >= 0 && x < width && y < height && data[y * width + x] === 1;
  const contour: OcrPoint[] = [{ x: start.x, y: start.y }];
  let x = start.x;
  let y = start.y;
  let backtrack = 0;
  const first = { x, y, backtrack };
  for (let count = 0; count < limit; count++) {
    let found = false;
    for (let k = 1; k <= 8; k++) {
      const direction = (backtrack + k) % 8;
      const nx = x + STEPS[direction][0];
      const ny = y + STEPS[direction][1];
      if (on(nx, ny)) {
        const previous = (direction + 7) % 8;
        const px = x + STEPS[previous][0];
        const py = y + STEPS[previous][1];
        backtrack = STEPS.findIndex(([dx, dy]) => nx + dx === px && ny + dy === py);
        if (backtrack < 0) backtrack = (direction + 4) % 8;
        x = nx;
        y = ny;
        found = true;
        break;
      }
    }
    if (!found) break;
    if (x === first.x && y === first.y && backtrack === first.backtrack) break;
    contour.push({ x, y });
  }
  return contour;
}
