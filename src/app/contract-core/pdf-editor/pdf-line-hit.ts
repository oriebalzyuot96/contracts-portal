import type { PdfRect } from './models/geometry-pdf-rect.model';
import { LINE_SLOP } from './constants/line-hit.constants';
import type { LineArea } from './models/line-hit-line-area.model';

/** Points from `at` to the nearest edge of `area`; 0 inside it. */
function distanceTo(area: LineArea, at: { x: number; y: number }): number {
  const dx = Math.max(area.x - at.x, 0, at.x - (area.x + area.width));
  const dy = Math.max(area.y - at.y, 0, at.y - (area.y + area.height));
  return Math.hypot(dx, dy);
}

/** The line a press at `at` (page points) lands on, allowing `slop` points around each line. */
export function lineAt<T extends LineArea>(
  lines: readonly T[],
  at: { x: number; y: number },
  slop = LINE_SLOP
): T | null {
  let best: T | null = null;
  let bestDistance = Infinity;
  for (const line of lines) {
    const distance = distanceTo(line, at);
    if (distance > slop) continue;
    const closer =
      distance < bestDistance ||
      (distance === bestDistance && best && line.width * line.height < best.width * best.height);
    if (closer) {
      best = line;
      bestDistance = distance;
    }
  }
  return best;
}

/** The line `area` would cover, nearest to `at` first; null when it sits on empty space. */
export function lineUnder<T extends LineArea>(
  lines: readonly T[],
  area: PdfRect,
  at: { x: number; y: number }
): T | null {
  const covered = lines.filter(
    line =>
      line.x < area.x + area.width &&
      area.x < line.x + line.width &&
      line.y < area.y + area.height &&
      area.y < line.y + line.height
  );
  if (!covered.length) return null;
  return covered.reduce((a, b) => (distanceTo(b, at) < distanceTo(a, at) ? b : a));
}
