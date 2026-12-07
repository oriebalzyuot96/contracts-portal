/**
 * The diagonal borders of a table cell (w:tl2br, w:tr2bl) with their line style: single, double (two
 * thin lines) or dotted and dashed. The page view and the PDF export both stroke from these lines.
 */
import type { Border } from './styles.types';

export interface DiagonalStroke {
  width: number;
  /** Perpendicular distance of each line from the corner-to-corner line. */
  offsets: number[];
  /** Dash pattern, empty for a solid line. */
  dash: number[];
}

const MIN_WIDTH = 0.75;
const DOUBLE = new Set(['double', 'triple', 'thinThickSmallGap', 'thickThinSmallGap']);

/** How a diagonal border is stroked; null for none. Sizes are in pixels, a border's size being eighths of a point. */
export function diagonalStroke(b: Border): DiagonalStroke | null {
  if (b.style === 'none' || b.style === 'nil') return null;
  const width = Math.max(b.size / 6, MIN_WIDTH);
  if (DOUBLE.has(b.style)) {
    const total = Math.max(width, 3);
    return { width: total / 3, offsets: [-total / 3, total / 3], dash: [] };
  }
  if (b.style === 'dotted') return { width, offsets: [0], dash: [width, width] };
  if (/dash/i.test(b.style)) return { width, offsets: [0], dash: [width * 3, width * 2] };
  return { width, offsets: [0], dash: [] };
}

/** Whether the stroke is one solid line, which the page view draws as a gradient stripe. */
export const isPlainStroke = (s: DiagonalStroke) => s.offsets.length === 1 && !s.dash.length;

/** The lines of a stroke along the cell's diagonal, each long enough to be cut by the cell's edges. */
export function diagonalLines(s: DiagonalStroke, from: readonly [number, number], to: readonly [number, number]): [number, number, number, number][] {
  const [dx, dy] = [to[0] - from[0], to[1] - from[1]];
  const len = Math.hypot(dx, dy) || 1;
  const [ux, uy] = [dx / len, dy / len];
  return s.offsets.map(o => [
    from[0] - ux * len - uy * o,
    from[1] - uy * len + ux * o,
    to[0] + ux * len - uy * o,
    to[1] + uy * len + ux * o,
  ]);
}

/** A w by h picture of the diagonal for a CSS background, as an SVG data URL; down runs from the top left. */
export function diagonalSvgUrl(b: Border, down: boolean, w: number, h: number): string | null {
  const stroke = diagonalStroke(b);
  if (!stroke) return null;
  const lines = diagonalLines(stroke, down ? [0, 0] : [0, h], down ? [w, h] : [w, 0]);
  const dash = stroke.dash.length ? ` stroke-dasharray="${stroke.dash.map(v => +v.toFixed(2)).join(' ')}"` : '';
  const els = lines
    .map(([x1, y1, x2, y2]) => `<line x1="${+x1.toFixed(2)}" y1="${+y1.toFixed(2)}" x2="${+x2.toFixed(2)}" y2="${+y2.toFixed(2)}"/>`)
    .join('');
  const color = /^#?[0-9a-f]{6}$/i.test(b.color) ? `#${b.color.replace('#', '')}` : '#000000';
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}" viewBox="0 0 ${w} ${h}"><g stroke="${color}" stroke-width="${+stroke.width.toFixed(2)}"${dash} fill="none">${els}</g></svg>`;
  return `url("data:image/svg+xml,${encodeURIComponent(svg)}")`;
}
