import type { PdfGuideLine } from './models/model-pdf-guide-line.model';
import type { PdfRect } from './models/geometry-pdf-rect.model';
import type { SpacingSnap } from './models/spacing-snap.model';
const crossesX = (a: PdfRect, b: PdfRect): boolean => a.x < b.x + b.width && b.x < a.x + a.width;
const crossesY = (a: PdfRect, b: PdfRect): boolean => a.y < b.y + b.height && b.y < a.y + a.height;

/** Gaps between neighbours in the same column (`vertical`) or row, from the fields that stay. */
function gapsOf(others: readonly PdfRect[], vertical: boolean): { gap: number; a: PdfRect; b: PdfRect }[] {
  const out: { gap: number; a: PdfRect; b: PdfRect }[] = [];
  for (const a of others) {
    for (const b of others) {
      if (a === b) continue;
      const lined = vertical ? crossesX(a, b) : crossesY(a, b);
      const gap = vertical ? b.y - (a.y + a.height) : b.x - (a.x + a.width);
      if (!lined || gap <= 0) continue;
      // Only next neighbours count: nothing else in the line sits between them.
      const between = others.some(c => c !== a && c !== b && (vertical
        ? crossesX(c, a) && c.y >= a.y + a.height && c.y + c.height <= b.y
        : crossesY(c, a) && c.x >= a.x + a.width && c.x + c.width <= b.x));
      if (!between) out.push({ gap, a, b });
    }
  }
  return out;
}

function gapLine(a: PdfRect, b: PdfRect, vertical: boolean): PdfGuideLine {
  if (vertical) {
    const x = (Math.max(a.x, b.x) + Math.min(a.x + a.width, b.x + b.width)) / 2;
    return { x1: x, y1: a.y + a.height, x2: x, y2: b.y, kind: 'gap' };
  }
  const y = (Math.max(a.y, b.y) + Math.min(a.y + a.height, b.y + b.height)) / 2;
  return { x1: a.x + a.width, y1: y, x2: b.x, y2: y, kind: 'gap' };
}

/**
 * While a field is dragged: when its gap to the field just above (or to its left) comes within
 * `threshold` of a gap already used between two other fields in a column (or row), it snaps to
 * that gap, and both gaps are drawn so the equal spacing is visible.
 */
export function spacingSnap(moving: PdfRect, others: readonly PdfRect[], threshold: number): SpacingSnap {
  const guides: PdfGuideLine[] = [];
  let x: number | null = null;
  let y: number | null = null;
  for (const vertical of [true, false]) {
    const before = others
      .filter(o => (vertical ? crossesX(o, moving) && o.y + o.height <= moving.y + threshold : crossesY(o, moving) && o.x + o.width <= moving.x + threshold))
      .sort((p, q) => (vertical ? q.y + q.height - (p.y + p.height) : q.x + q.width - (p.x + p.width)))[0];
    if (!before) continue;
    const current = vertical ? moving.y - (before.y + before.height) : moving.x - (before.x + before.width);
    let best: { gap: number; a: PdfRect; b: PdfRect } | null = null;
    for (const candidate of gapsOf(others, vertical)) {
      const off = Math.abs(candidate.gap - current);
      if (off <= threshold && (!best || off < Math.abs(best.gap - current))) best = candidate;
    }
    if (!best) continue;
    const snapped = vertical
      ? { ...moving, y: before.y + before.height + best.gap }
      : { ...moving, x: before.x + before.width + best.gap };
    if (vertical) y = snapped.y;
    else x = snapped.x;
    guides.push(gapLine(best.a, best.b, vertical), gapLine(before, snapped, vertical));
  }
  return { x, y, guides };
}
