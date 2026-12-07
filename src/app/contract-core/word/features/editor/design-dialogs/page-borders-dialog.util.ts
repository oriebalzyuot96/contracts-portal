import type { PageBorderLine } from '../../../engine/page-borders';

/** One stroke of a line sample: its CSS border-top and the gap above it, in pixels. */
export interface LineBand {
  css: string;
  gap: number;
}

/** Line styles drawn as two or three parallel strokes: each entry is [weight, gap before] in multiples of the line width. */
const COMPOUND: Record<string, [number, number][]> = {
  double: [[1, 0], [1, 1]],
  triple: [[1, 0], [1, 1], [1, 1]],
  thinThickSmallGap: [[0.5, 0], [2, 0.5]],
  thickThinSmallGap: [[2, 0], [0.5, 0.5]],
  thinThickThinSmallGap: [[0.5, 0], [2, 0.5], [0.5, 0.5]],
  thinThickMediumGap: [[0.5, 0], [2, 1]],
  thickThinMediumGap: [[2, 0], [0.5, 1]],
  thinThickLargeGap: [[0.5, 0], [2, 2]],
  thickThinLargeGap: [[2, 0], [0.5, 2]],
};
const STROKE: Record<string, string> = {
  dotted: 'dotted', dashSmallGap: 'dashed', dashed: 'dashed', dotDash: 'dashed', dotDotDash: 'dotted', dashDotStroked: 'dashed',
  threeDEmboss: 'ridge', threeDEngrave: 'groove', outset: 'outset', inset: 'inset',
};

export const inkOf = (color: string) => (color === 'auto' ? 'var(--wce-paper-ink)' : '#' + color);
const widthOf = (sz: number) => Math.max(1, sz / 6);

/** The strokes that draw a line style at its width, as the style list and the preview show it. */
export function lineBands(line: Pick<PageBorderLine, 'val' | 'sz' | 'color'>): LineBand[] {
  const w = widthOf(line.sz);
  const ink = inkOf(line.color);
  const parts = COMPOUND[line.val];
  if (parts) return parts.map(([k, gap]) => ({ css: `${Math.max(1, Math.round(w * k))}px solid ${ink}`, gap: Math.max(1, Math.round(w * gap)) * (gap ? 1 : 0) }));
  const stroke = STROKE[line.val] ?? 'solid';
  const px = line.val === 'thick' ? w * 2 : stroke === 'ridge' || stroke === 'groove' || stroke === 'outset' || stroke === 'inset' ? Math.max(3, w) : w;
  return [{ css: `${Math.round(px * 2) / 2}px ${stroke} ${ink}`, gap: 0 }];
}

/** One side of the preview box as a single CSS border, which approximates compound styles with double. */
export function sideCss(line: PageBorderLine | undefined): string {
  if (!line) return 'none';
  const bands = lineBands(line);
  if (bands.length === 1) return bands[0].css;
  const total = bands.reduce((n, b) => n + b.gap + parseFloat(b.css), 0);
  return `${Math.max(3, Math.round(total))}px double ${inkOf(line.color)}`;
}
