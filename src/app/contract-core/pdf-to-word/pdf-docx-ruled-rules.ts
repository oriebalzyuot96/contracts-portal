import type { DocxBorder, DocxShape } from './pdf-docx.types';

export const THIN = 2.5;
export const MIN_RULE = 3;
export const TOLERANCE = 3;
/**
 * Pieces of one rule lie this close to the same line. pdfplumber snaps near-parallel edges at 3 pt;
 * 1.5 pt joins a rule drawn in pieces and leaves a double rule, which sits about a line-width apart.
 */
const SAME_RULE = 1.5;

export interface Segment {
  readonly horizontal: boolean;
  /** The y of a horizontal rule, the x of a vertical one. */
  readonly pos: number;
  readonly from: number;
  readonly to: number;
  readonly border: DocxBorder;
  /** The edge of a filled box: it tells where cells end but draws no line. */
  readonly virtual?: boolean;
  readonly shapes: readonly DocxShape[];
}

export interface PageRules {
  readonly segments: Segment[];
  readonly fills: DocxShape[];
  /** Filled boxes that lie loose inside a ruled cell: the colour behind a word, not a cell of their own. */
  readonly highlights: DocxShape[];
}

/**
 * Rules drawn in pieces, one per cell with a gap where rules cross, as one rule each: a piece that
 * meets no crossing rule (the side of a cell that spans rows) still belongs to its grid.
 */
function joined(segments: readonly Segment[]): Segment[] {
  const out: Segment[] = [];
  const near = new Map<string, number[]>();
  const bucket = (horizontal: boolean, pos: number) => `${horizontal ? 1 : 0}:${Math.round(pos / SAME_RULE)}`;
  for (const piece of [...segments].sort((a, b) => a.from - b.from)) {
    let at = -1;
    for (const key of [bucket(piece.horizontal, piece.pos - SAME_RULE), bucket(piece.horizontal, piece.pos), bucket(piece.horizontal, piece.pos + SAME_RULE)]) {
      for (const index of near.get(key) ?? []) {
        const rule = out[index];
        if (
          rule.horizontal === piece.horizontal &&
          Math.abs(rule.pos - piece.pos) <= SAME_RULE &&
          rule.border.color === piece.border.color &&
          piece.from <= rule.to + TOLERANCE
        ) {
          at = index;
          break;
        }
      }
      if (at >= 0) break;
    }
    if (at < 0) {
      near.get(bucket(piece.horizontal, piece.pos))?.push(out.length) ?? near.set(bucket(piece.horizontal, piece.pos), [out.length]);
      out.push(piece);
    } else
      out[at] = {
        ...out[at],
        to: Math.max(out[at].to, piece.to),
        shapes: [...out[at].shapes, ...piece.shapes],
      };
  }
  return out;
}

/** How far the nearest rule on one side of a box lies from the box's edge there; Infinity when no rule runs on that side. */
function gapTo(rules: readonly Segment[], edge: number, side: 1 | -1): number {
  const gaps = rules.map(rule => (rule.pos - edge) * side).filter(gap => gap >= -TOLERANCE);
  return gaps.length ? Math.max(0, Math.min(...gaps)) : Infinity;
}

function adjoins(a: DocxShape, b: DocxShape): boolean {
  const overlapX = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const overlapY = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  const besideX = Math.min(Math.abs(a.x - (b.x + b.width)), Math.abs(a.x + a.width - b.x)) <= TOLERANCE;
  const besideY = Math.min(Math.abs(a.y - (b.y + b.height)), Math.abs(a.y + a.height - b.y)) <= TOLERANCE;
  return (besideX && overlapY > 0) || (besideY && overlapX > 0);
}

/**
 * Whether a filled box lies loose inside a cell drawn with rules: rules run on all four of its sides,
 * it reaches from rule to rule neither across nor down, and no other filled box continues it. A band
 * of fill from one side of its cell to the other, or a box among boxes that tile a grid, marks cells.
 */
function loose(box: DocxShape, rules: readonly Segment[], panels: readonly DocxShape[]): boolean {
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const upright = rules.filter(rule => !rule.horizontal && rule.from <= cy && rule.to >= cy);
  const level = rules.filter(rule => rule.horizontal && rule.from <= cx && rule.to >= cx);
  const left = gapTo(upright, box.x, -1);
  const right = gapTo(upright, box.x + box.width, 1);
  const top = gapTo(level, box.y, -1);
  const bottom = gapTo(level, box.y + box.height, 1);
  if (![left, right, top, bottom].every(Number.isFinite)) return false;
  if ((left <= TOLERANCE && right <= TOLERANCE) || (top <= TOLERANCE && bottom <= TOLERANCE)) return false;
  return !panels.some(other => other !== box && adjoins(box, other));
}

function edgesOf(shape: DocxShape, color: string, width: number, virtual: boolean): Segment[] {
  const edge = (horizontal: boolean, pos: number, from: number, to: number): Segment => ({
    horizontal,
    pos,
    from,
    to,
    border: { color, width },
    shapes: [shape],
    virtual,
  });
  return [
    edge(true, shape.y, shape.x, shape.x + shape.width),
    edge(true, shape.y + shape.height, shape.x, shape.x + shape.width),
    edge(false, shape.x, shape.y, shape.y + shape.height),
    edge(false, shape.x + shape.width, shape.y, shape.y + shape.height),
  ];
}

/** The rules a page's shapes draw, the edges of its filled boxes that mark cells, and its fills. */
export function rulesOf(shapes: readonly DocxShape[]): PageRules {
  const drawn: Segment[] = [];
  const fills: DocxShape[] = [];
  const panels: DocxShape[] = [];
  const rule = (shape: DocxShape, horizontal: boolean, pos: number, from: number, to: number, color: string, width: number) =>
    drawn.push({ horizontal, pos, from, to, border: { color, width }, shapes: [shape] });
  for (const s of shapes) {
    if (s.line) {
      if (s.height <= 0.5 && s.stroke) rule(s, true, s.y, s.x, s.x + s.width, s.stroke, s.strokeWidth);
      else if (s.width <= 0.5 && s.stroke) rule(s, false, s.x, s.y, s.y + s.height, s.stroke, s.strokeWidth);
      continue;
    }
    const thick = Math.min(s.width, s.height);
    if (s.fill && !s.stroke && thick <= THIN && Math.max(s.width, s.height) >= MIN_RULE) {
      if (s.height <= s.width) rule(s, true, s.y + s.height / 2, s.x, s.x + s.width, s.fill, s.height);
      else rule(s, false, s.x + s.width / 2, s.y, s.y + s.height, s.fill, s.width);
      continue;
    }
    if (s.stroke) drawn.push(...edgesOf(s, s.stroke, s.strokeWidth, false));
    if (s.fill) {
      fills.push(s);
      if (!s.stroke && thick > THIN) panels.push(s);
    }
  }
  const segments = joined(drawn);
  const highlights: DocxShape[] = [];
  for (const panel of panels) {
    if (loose(panel, segments, panels)) highlights.push(panel);
    else segments.push(...edgesOf(panel, panel.fill as string, 0, true));
  }
  return { segments, fills, highlights };
}
