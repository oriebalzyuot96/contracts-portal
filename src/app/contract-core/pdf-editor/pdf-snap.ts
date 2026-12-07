import type { PdfRect } from './models/geometry-pdf-rect.model';
import type { PdfSize } from './models/geometry-pdf-size.model';
import type { SnapGuide } from './models/snap-guide.model';

/** The left, centre and right (or top, middle and bottom) of a rect along one axis. */
function stops(rect: PdfRect, axis: 'x' | 'y'): number[] {
  const start = axis === 'x' ? rect.x : rect.y;
  const length = axis === 'x' ? rect.width : rect.height;
  return [start, start + length / 2, start + length];
}

/** The smallest move along one axis that puts an edge or the centre of `rect` on a target. */
function snapAxis(
  rect: PdfRect,
  axis: 'x' | 'y',
  targets: readonly number[],
  threshold: number
): { delta: number; at: number[] } | null {
  let best: { delta: number; at: number[] } | null = null;
  for (const stop of stops(rect, axis)) {
    for (const target of targets) {
      const delta = target - stop;
      if (Math.abs(delta) > threshold) continue;
      if (!best || Math.abs(delta) < Math.abs(best.delta) - 1e-6) best = { delta, at: [target] };
      else if (Math.abs(delta - best.delta) < 1e-6 && !best.at.includes(target))
        best.at.push(target);
    }
  }
  return best;
}

/** Whether two rects share some of their extent along the given axis' cross direction. */
function sharesBand(a: PdfRect, b: PdfRect, axis: 'x' | 'y'): boolean {
  return axis === 'x'
    ? a.y < b.y + b.height && b.y < a.y + a.height
    : a.x < b.x + b.width && b.x < a.x + a.width;
}

/**
 * Where `rect` would sit to leave the same gap as its neighbours on a row (or column): centred
 * between the nearest one before and after it, or continuing the gap of the two nearest on one
 * side. Only objects that share its row count. `at` lists the edges the gaps are measured from.
 */
function gapSnap(
  rect: PdfRect,
  others: readonly PdfRect[],
  axis: 'x' | 'y',
  threshold: number
): { delta: number; at: number[] } | null {
  const start = (r: PdfRect): number => (axis === 'x' ? r.x : r.y);
  const length = (r: PdfRect): number => (axis === 'x' ? r.width : r.height);
  const end = (r: PdfRect): number => start(r) + length(r);
  const row = others.filter(o => sharesBand(rect, o, axis)).sort((a, b) => start(a) - start(b));
  const before = row.filter(o => end(o) <= start(rect) + threshold);
  const after = row.filter(o => start(o) >= end(rect) - threshold);
  const candidates: { target: number; at: number[] }[] = [];
  const near = before[before.length - 1];
  const far = after[0];
  if (near && far) {
    candidates.push({ target: (end(near) + start(far) - length(rect)) / 2, at: [end(near), start(far)] });
  }
  if (before.length >= 2) {
    const a = before[before.length - 2];
    const gap = start(near) - end(a);
    if (gap > 0) candidates.push({ target: end(near) + gap, at: [end(a), start(near)] });
  }
  if (after.length >= 2) {
    const b = after[1];
    const gap = start(b) - end(far);
    if (gap > 0) candidates.push({ target: start(far) - gap - length(rect), at: [end(far), start(b)] });
  }
  let best: { delta: number; at: number[] } | null = null;
  for (const { target, at } of candidates) {
    const delta = target - start(rect);
    if (Math.abs(delta) <= threshold && (!best || Math.abs(delta) < Math.abs(best.delta))) {
      best = { delta, at };
    }
  }
  return best;
}

/**
 * Moves `rect` onto the page's centre lines and the edges and centres of `others` when one of its
 * own edges or its centre is within `threshold` points, and says which guides it lined up with.
 * The result stays on the page.
 */
export function snapRect(
  rect: PdfRect,
  others: readonly PdfRect[],
  page: PdfSize,
  threshold: number
): { rect: PdfRect; guides: SnapGuide[] } {
  const xs = [page.width / 2, ...others.flatMap(o => stops(o, 'x'))];
  const ys = [page.height / 2, ...others.flatMap(o => stops(o, 'y'))];
  const sx = snapAxis(rect, 'x', xs, threshold) ?? gapSnap(rect, others, 'x', threshold);
  const sy = snapAxis(rect, 'y', ys, threshold) ?? gapSnap(rect, others, 'y', threshold);
  const x = Math.max(0, Math.min(rect.x + (sx?.delta ?? 0), page.width - rect.width));
  const y = Math.max(0, Math.min(rect.y + (sy?.delta ?? 0), page.height - rect.height));
  const snapped = { ...rect, x, y };
  const guides: SnapGuide[] = [
    ...(sx && x === rect.x + sx.delta ? sx.at.map(at => ({ axis: 'x' as const, at })) : []),
    ...(sy && y === rect.y + sy.delta ? sy.at.map(at => ({ axis: 'y' as const, at })) : []),
  ];
  return { rect: snapped, guides };
}
