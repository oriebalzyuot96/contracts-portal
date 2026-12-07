/**
 * The page's non-text drawing: filled and bordered boxes (table cells, paragraph shading and
 * borders, page borders, the footnote rule), floating pictures, shapes and groups, and line
 * numbers, each in page pixels as the editor's page places them.
 */
import { formatNumber } from '@contract-core/pdf-library';
import { TextDirection } from '@contract-core/pdf-library/fonts/truetype';
import type { Draw } from '../layout';
import type { GroupItem, ObjectInline, ShapeInfo } from '../model';
import type { Border } from '../styles';
import { diagonalLines, diagonalStroke } from '../cell-diagonal';
import { hexColor } from './colors';
import { metricsOf, OVERLAY_FAMILY, primaryFamily } from './font-map';
import { fillColor, strokeColor, textRunOps } from './glyphs';
import { baselineOf, type LinePainter } from './line-paint';
import { boxMatrix, cm, lineMatrix } from './matrix';
import { imageOps, placeholderBoxOps, shapeOps } from './pictures';

const n = (v: number) => formatNumber(Math.round(v * 1000) / 1000);
const PX_PER_PT = 96 / 72;
/** Word art fills its box at this share of the box height, as the editor's page draws it. */
const WORD_ART_SIZE = 0.8;

type RectDraw = Extract<Draw, { t: 'rect' }>;
type NumDraw = Extract<Draw, { t: 'num' }>;
type AnchorDraw = Extract<Draw, { t: 'anchor' }>;

/** Dash pattern of a CSS border style the editor maps a w:val to. */
function dashOf(style: string, width: number): string {
  if (style === 'dotted') return `[${n(width)} ${n(width)}] 0 d`;
  if (/dash/i.test(style)) return `[${n(width * 3)} ${n(width * 2)}] 0 d`;
  return '[] 0 d';
}

const DOUBLE = new Set(['double', 'triple', 'thinThickSmallGap', 'thickThinSmallGap']);
const SIDES = ['top', 'right', 'bottom', 'left'] as const;
type Side = (typeof SIDES)[number];

interface BorderStroke {
  color: string;
  dash: string;
  /** The whole width of the border, both lines and the gap of a double one. */
  total: number;
  /** Each line as its offset from the middle of the border and its thickness. */
  lines: [number, number][];
}

/** How a border is stroked at the width the document gives it, `double` as two thin lines; null for none. */
function strokeOf(
  b: Border | undefined): BorderStroke | null {
  if (!b || b.style === 'none' || b.style === 'nil') return null;
  const color = hexColor(b.color) ?? '#000000';
  const width = b.size / 6;
  if (DOUBLE.has(b.style)) {
    const total = Math.max(width, 3);
    return {
      color,
      dash: '[] 0 d',
      total,
      lines: [
        [-total / 3, total / 3],
        [total / 3, total / 3],
      ],
    };
  }
  return width > 0 ? { color, dash: dashOf(b.style, width), total: width, lines: [[0, width]] } : null;
}

/** A border stroked along `from` to `to`, its middle at `middle` on the other axis. */
function strokeOps(s: BorderStroke, upright: boolean, middle: number, from: number, to: number): string {
  const lines = s.lines.map(([offset, thickness]) => {
    const at = n(middle + offset);
    return upright ? `${n(thickness)} w ${at} ${n(from)} m ${at} ${n(to)} l S` : `${n(thickness)} w ${n(from)} ${at} m ${n(to)} ${at} l S`;
  });
  return `${strokeColor(s.color)} ${s.dash} ${lines.join(' ')}`;
}

/** One side of a border-box border, drawn inside the box. */
function side(b: Border | undefined, which: Side, w: number, h: number): string {
  const s = strokeOf(b);
  if (!s) return '';
  const half = s.total / 2;
  if (which === 'top') return strokeOps(s, false, half, 0, w);
  if (which === 'bottom') return strokeOps(s, false, h - half, 0, w);
  return strokeOps(s, true, which === 'left' ? half : w - half, 0, h);
}

interface CellEdge {
  upright: boolean;
  /** Where the edge of the cell's box lies, across the border. */
  at: number;
  /** 1 when the cell lies after the edge, -1 when before it. */
  inward: 1 | -1;
  stroke: BorderStroke;
  /** The stretches of the edge still to draw. */
  rest: [number, number][];
}

const EDGE_SNAP = 20;
const MIN_STRETCH = 0.01;

function cellEdges(d: RectDraw): CellEdge[] {
  const out: CellEdge[] = [];
  for (const which of SIDES) {
    const stroke = strokeOf(d.borders?.[which]);
    if (!stroke) continue;
    const upright = which === 'left' || which === 'right';
    const at = which === 'left' ? d.x : which === 'right' ? d.x + d.w : which === 'top' ? d.y : d.y + d.h;
    const inward = which === 'left' || which === 'top' ? 1 : -1;
    out.push({
      upright,
      at,
      inward,
      stroke,
      rest: [upright ? [d.y, d.y + d.h]
            : [d.x, d.x + d.w]],
    });
  }
  return out;
}

const without = (rest: [number, number][], a: number, b: number): [number, number][] =>
  rest
    .flatMap(([from, to]): [number, number][] =>
      b <= from || a >= to
        ? [[from, to]]
        : [
            [from, a],
            [b, to],
          ]
    )
    .filter(([from, to]) => to - from > MIN_STRETCH);

/**
 * The borders of table cells in page pixels. Where two cells meet, the edge carries one border, the wider
 * of the two, centred on the edge as Word rules a table; elsewhere a border lies inside its own cell.
 */
function cellRuleOps(cells: RectDraw[]): string {
  const byEdge = new Map<string, CellEdge[]>();
  for (const e of cells.flatMap(cellEdges)) {
    const key = `${e.upright ? 'v' : 'h'}${Math.round(e.at * EDGE_SNAP)}`;
    byEdge.set(key, [...(byEdge.get(key) ?? []), e]);
  }
  const parts: string[] = [];
  for (const edges of byEdge.values()) {
    for (const before of edges.filter(e => e.inward === -1))
      for (const after of edges.filter(e => e.inward === 1))
        for (const [from, to] of before.rest) {
          for (const [otherFrom, otherTo] of after.rest) {
    const [a, b] = [Math.max(from, otherFrom), Math.min(to, otherTo)];
            if (b - a <= MIN_STRETCH) continue;
            const wider = after.stroke.total > before.stroke.total ? after : before;
            parts.push(strokeOps(wider.stroke, wider.upright, before.at, a, b));
            before.rest = without(before.rest, a, b);
            after.rest = without(after.rest, a, b);
          }
        }
    for (const e of edges) for (const [from, to] of e.rest) parts.push(strokeOps(e.stroke, e.upright, e.at + (e.inward * e.stroke.total) / 2, from, to));
  }
  return parts.length ? `q ${parts.join(' ')} Q` : '';
}

/** The boxes of a page in drawing order, then the borders of its table cells over their fills. */
export function rectsOps(draws: RectDraw[]): string[] {
  const cells = new Set(draws.filter(d => d.cell && !d.rot && !d.turn?.length));
  return [...draws.map(d => rectOps(d, !cells.has(d))), cellRuleOps([...cells])];
}

export function rectOps(d: RectDraw, sides = true): string {
  const fill = hexColor(d.fill);
  const parts: string[] = [];
  if (fill) parts.push(`${fillColor(fill)} 0 0 ${n(d.w)} ${n(d.h)} re f`);
  const b = d.borders ?? {};
  for (const s of sides ? SIDES : []) {
    const ops = side(b[s], s, d.w, d.h);
    if (ops) parts.push(ops);
  }
  for (const [border, from, to] of [[b.diagDown, [0, 0], [d.w, d.h]], [b.diagUp, [0, d.h], [d.w, 0]]] as const) {
    const stroke = border && diagonalStroke(border);
    if (!border || !stroke) continue;
    const color = hexColor(border.color) ?? '#000000';
    const dash = stroke.dash.length ? `[${stroke.dash.map(n).join(' ')}] 0 d` : '[] 0 d';
    const lines = diagonalLines(stroke, from, to).map(
      ([x1, y1, x2, y2]) => `${n(x1)} ${n(y1)} m ${n(x2)} ${n(y2)} l S`
    );
    parts.push(`q 0 0 ${n(d.w)} ${n(d.h)} re W n ${strokeColor(color)} ${dash} ${n(stroke.width)} w ${lines.join(' ')} Q`);
  }
  if (!parts.length) return '';
  return `q ${cm(lineMatrix(d.x, d.y, d.turn, d.rot))} ${parts.join(' ')} Q`;
}

/** A line number, right-aligned in its box as the page's `text-align: end` puts it. */
export function numOps(d: NumDraw, painter: LinePainter): string {
  const family = primaryFamily(d.font.family);
  const pick = painter.fonts.pick(family, d.font.bold, d.text, true, d.font.italic);
  const size = d.font.sizePt * PX_PER_PT;
  const width = pick.font.widthOfTextAtSize(d.text, size);
  const m = metricsOf(family);
  const baseline = d.y + Math.max(baselineOf(d.line), d.h / 2 + ((m.ascent - m.descent) * size) / 2);
  return textRunOps({
    font: pick.font,
    resource: painter.font(pick.font),
    text: d.text,
    rtl: false,
    size,
    x: d.x + d.w - width,
    baseline,
    width,
    letterSpacing: 0,
    wordSpacing: 0,
    italic: d.font.italic && !pick.slanted,
    color: '#000000',
  }).ops;
}

function shapeBody(
  shape: ShapeInfo,
  w: number,
  h: number,
  src: string | null,
  painter: LinePainter
): string {
  const picture = shape.picture && src ? painter.image(src) : null;
  let ops = shapeOps(shape, w, h, picture);
  if (shape.picture && src && !picture && !ops.trim()) ops = placeholderBoxOps(0, 0, w, h);
  if (shape.text) {
    const size = h * WORD_ART_SIZE;
    const pick = painter.fonts.pick(OVERLAY_FAMILY, false, shape.text);
    const width = pick.font.widthOfTextAtSize(shape.text, size);
    const m = metricsOf(OVERLAY_FAMILY);
    ops = textRunOps({
      font: pick.font,
      resource: painter.font(pick.font),
      text: shape.text,
      rtl: pick.font.paragraphDirection(shape.text) === TextDirection.Rtl,
      size,
      x: (w - width) / 2,
      baseline: h / 2 + ((m.ascent - m.descent) * size) / 2,
      width,
      letterSpacing: 0,
      wordSpacing: 0,
      italic: false,
      color: hexColor(shape.fill) ?? '#000000',
    }).ops;
  }
  return ops;
}

function groupOps(items: readonly GroupItem[], painter: LinePainter): string {
  return items
    .map(g => {
      let body = '';
      if (g.shape) body = shapeBody(g.shape, g.w, g.h, g.src, painter);
      else if (g.items) body = groupOps(g.items, painter);
      else if (g.src) {
        const image = painter.image(g.src);
        body = image ? imageOps(image, g.w, g.h) : placeholderBoxOps(0, 0, g.w, g.h);
      }
      return body ? `q ${cm(boxMatrix(g.x, g.y, g.w, g.h, g.xf))} ${body} Q` : '';
    })
    .filter(Boolean)
    .join(' ');
}

/** Pictures each group, shape or picture of a floating (or line-placed) object needs. */
export function objectSources(i: ObjectInline): { src: string; w: number; h: number }[] {
  const out: { src: string; w: number; h: number }[] = [];
  const walk = (items: readonly GroupItem[]) => {
    for (const g of items) {
      if (g.items) walk(g.items);
      else if (g.src) out.push({ src: g.src, w: g.w, h: g.h });
    }
  };
  if (i.group) walk(i.group);
  else if (i.src) out.push({ src: i.src, w: i.widthPx, h: i.heightPx });
  return out;
}

/** A floating object drawn at its place; empty when it has nothing to draw. */
export function anchorOps(d: AnchorDraw, painter: LinePainter): string {
  const i = d.inline;
  const h = Math.max(i.heightPx, 2);
  let body = '';
  if (i.group) body = groupOps(i.group, painter);
  else if (i.shape) body = shapeBody(i.shape, i.widthPx, h, i.src, painter);
  else if (i.src) {
    const image = painter.image(i.src);
    body = image
      ? imageOps(image, i.widthPx, h, i.crop)
      : placeholderBoxOps(0, 0, i.widthPx, h);
  }
  return body ? `q ${cm(boxMatrix(d.x, d.y, i.widthPx, h, i.xf))} ${body} Q` : '';
}

/** Alternative text of an object, and whether it is marked decorative or is only a drawn shape. */
export function objectAlt(i: ObjectInline): { alt: string; decorative: boolean } {
  const decorative = i.run.getElementsByTagNameNS('*', 'decorative').length > 0;
  const alt = i.alt?.trim() || i.shape?.text?.trim() || '';
  const picture = !!i.src && !i.shape && !i.group;
  return { alt, decorative: decorative || (!alt && !picture) };
}
