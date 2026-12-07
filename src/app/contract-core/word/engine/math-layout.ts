import { isPlainRun, mPart, mProps, mVal, runText } from './equation-read';
import { M_NS, SIDE_LIMITS } from './equation-symbols';
import type { Inline } from './model';

/** Word sets equations in Cambria Math; the others stand in where it is not installed. */
export const MATH_FONT = "'Cambria Math', 'STIX Two Math', 'Latin Modern Math', 'Times New Roman', serif";

/** A character at (x, y), y down from the baseline; `sx`/`sy` stretch it about that point. */
export interface MathGlyph {
  x: number;
  y: number;
  text: string;
  px: number;
  italic: boolean;
  sx?: number;
  sy?: number;
}

/** A stroked polyline: fraction bars, radical signs, over and under bars, accents. */
export interface MathStroke {
  pts: [number, number][];
  w: number;
}

/**
 * A laid out equation: width, height above and depth below the baseline, and what to draw, in
 * pixels from its left edge and baseline.
 */
export interface MathBox {
  w: number;
  asc: number;
  desc: number;
  glyphs: MathGlyph[];
  strokes: MathStroke[];
}

export type MathMeasure = (text: string, px: number, italic: boolean) => number;

let canvasCtx: CanvasRenderingContext2D | null | undefined;
const widths = new Map<string, number>();

/** Width of `text` in the math font, measured once per text, size and slant. */
export const measureMath: MathMeasure = (text, px, italic) => {
  const key = `${italic ? 'i' : ''}${px}|${text}`;
  let w = widths.get(key);
  if (w !== undefined) return w;
  if (canvasCtx === undefined) canvasCtx = document.createElement('canvas').getContext('2d');
  if (canvasCtx) {
    canvasCtx.font = `${italic ? 'italic ' : ''}${px}px ${MATH_FONT}`;
    w = canvasCtx.measureText(text).width;
  } else w = text.length * px * 0.5;
  if (widths.size > 20000) widths.clear();
  widths.set(key, w);
  return w;
};

interface Ctx {
  px: number;
  base: number;
  display: boolean;
  measure: MathMeasure;
}

const ASC = 0.72;
const DESC = 0.22;
const AXIS = 0.25;
const RELATIONS = new Set([...'=<>≤≥≠≈≡∼≃≅∝→←⇒⇐↔⇔∈∉∋⊂⊃⊆⊇≪≫∥⊥:']);
const BINARY = new Set([...'+−±∓×÷·∪∩∧∨*']);
const ITALIC = /[A-Za-zα-ωϵϑϕϖ]/;
const SPACING_ACCENTS: Record<string, string> = {
  '̃': '˜', '̇': '˙', '̈': '¨', '́': '´', '̀': '`', '̆': '˘', '̊': '˚',
};

const empty = (px: number): MathBox => ({ w: 0, asc: px * ASC, desc: px * DESC, glyphs: [], strokes: [] });
const thick = (px: number) => Math.max(px * 0.055, 0.8);
const smaller = (c: Ctx): Ctx => ({ ...c, px: Math.max(c.px * 0.71, c.base * 0.5), display: false });
const inline = (c: Ctx): Ctx => (c.display ? { ...c, display: false } : c);

/** Copies `b`'s drawing into `into`, moved by (dx, dy). */
function put(into: MathBox, b: MathBox, dx: number, dy: number) {
  for (const g of b.glyphs) into.glyphs.push({ ...g, x: g.x + dx, y: g.y + dy });
  for (const s of b.strokes) into.strokes.push({ w: s.w, pts: s.pts.map(([x, y]) => [x + dx, y + dy]) });
  into.asc = Math.max(into.asc, b.asc - dy);
  into.desc = Math.max(into.desc, b.desc + dy);
}

function glyph(c: Ctx, text: string, italic = false): MathBox {
  const w = c.measure(text, c.px, italic);
  return { w, asc: c.px * ASC, desc: c.px * DESC, glyphs: [{ x: 0, y: 0, text, px: c.px, italic }], strokes: [] };
}

/** Lays boxes side by side on one baseline. */
function row(c: Ctx, boxes: MathBox[], gaps: number[] = []): MathBox {
  const out = empty(c.px);
  let x = 0;
  boxes.forEach((b, k) => {
    x += gaps[k] ?? 0;
    put(out, b, x, 0);
    x += b.w;
  });
  out.w = x;
  return out;
}

function runBox(c: Ctx, r: Element, lead: boolean): MathBox {
  const plain = isPlainRun(r);
  const out = empty(c.px);
  let x = 0;
  let first = lead;
  for (const raw of runText(r)) {
    const ch = raw === '-' ? '−' : raw;
    const rel = RELATIONS.has(ch);
    const bin = BINARY.has(ch) && !first;
    const space = rel ? c.px * 0.28 : bin ? c.px * 0.22 : 0;
    const g = glyph(c, ch, !plain && ITALIC.test(ch));
    x += space;
    put(out, g, x, 0);
    x += g.w + space + (ch === ',' ? c.px * 0.17 : 0);
    first = false;
  }
  out.w = x;
  return out;
}

/** The children of a container (m:e, m:num, m:oMath...), laid out in a row. */
function list(c: Ctx, e: Element | undefined): MathBox {
  if (!e) return empty(c.px);
  const boxes: MathBox[] = [];
  for (const k of Array.from(e.children)) {
    const b = node(c, k, boxes.length === 0);
    if (b) boxes.push(b);
  }
  return boxes.length ? row(c, boxes) : empty(c.px);
}

function fraction(c: Ctx, e: Element): MathBox {
  const type = mVal(mProps(e), 'type');
  if (type === 'lin') return row(c, [list(c, mPart(e, 'num')), glyph(c, '/'), list(c, mPart(e, 'den'))]);
  const sub = c.display ? { ...c, display: false } : smaller(c);
  const num = list(sub, mPart(e, 'num'));
  const den = list(sub, mPart(e, 'den'));
  const a = c.px * AXIS;
  const th = thick(c.px);
  const gap = c.px * 0.12;
  const pad = c.px * 0.1;
  const w = Math.max(num.w, den.w) + pad * 2;
  const out: MathBox = { w, asc: 0, desc: 0, glyphs: [], strokes: [] };
  put(out, num, (w - num.w) / 2, -a - th / 2 - gap - num.desc);
  put(out, den, (w - den.w) / 2, -a + th / 2 + gap + den.asc);
  if (type !== 'noBar') out.strokes.push({ w: th, pts: [[pad / 2, -a], [w - pad / 2, -a]] });
  return out;
}

function scripts(c: Ctx, base: MathBox, sub: MathBox | null, sup: MathBox | null, pre = false): MathBox {
  let u = sup ? Math.max(c.px * 0.38, base.asc - c.px * 0.28) : 0;
  let v = sub ? Math.max(c.px * 0.2, base.desc - c.px * 0.02) : 0;
  if (sub && sup) {
    const clash = sup.desc - u - (v - sub.asc) + c.px * 0.12;
    if (clash > 0) (v += clash / 2, (u += clash / 2));
  }
  const sw = Math.max(sub?.w ?? 0, sup?.w ?? 0) + c.px * 0.05;
  const out: MathBox = { w: base.w + sw, asc: base.asc, desc: base.desc, glyphs: [], strokes: [] };
  const bx = pre ? sw : 0;
  const sx = pre ? 0 : base.w + c.px * 0.03;
  put(out, base, bx, 0);
  if (sup) put(out, sup, pre ? sw - sup.w - c.px * 0.05 : sx, -u);
  if (sub) put(out, sub, pre ? sw - sub.w - c.px * 0.05 : sx, v);
  return out;
}

function radical(c: Ctx, e: Element): MathBox {
  const body = list(inline(c), mPart(e, 'e'));
  const degEl = mVal(mProps(e), 'degHide') === '1' ? undefined : mPart(e, 'deg');
  const deg = degEl && degEl.childElementCount ? list({ ...smaller(smaller(c)) }, degEl) : null;
  const th = thick(c.px);
  const top = -(body.asc + c.px * 0.12 + th / 2);
  const bottom = body.desc + c.px * 0.04;
  const h = bottom - top;
  const sw = c.px * 0.5 + h * 0.06;
  const shift = deg ? Math.max(0, deg.w - sw * 0.45) : 0;
  const out: MathBox = { w: shift + sw + body.w + c.px * 0.1, asc: -top + th, desc: bottom, glyphs: [], strokes: [] };
  const x0 = shift;
  out.strokes.push({
    w: th,
    pts: [
      [x0, top + h * 0.62],
      [x0 + sw * 0.22, top + h * 0.52],
      [x0 + sw * 0.5, bottom],
      [x0 + sw, top],
      [out.w, top],
    ],
  });
  put(out, body, x0 + sw + c.px * 0.04, 0);
  if (deg) put(out, deg, shift + sw * 0.45 - deg.w, top + h * 0.5 - deg.desc);
  return out;
}

function nary(c: Ctx, e: Element): MathBox {
  const pr = mProps(e);
  const chr = mVal(pr, 'chr') ?? '∫';
  const side = (mVal(pr, 'limLoc') ?? (SIDE_LIMITS.has(chr) ? 'subSup' : 'undOvr')) === 'subSup' || !c.display;
  const isInt = SIDE_LIMITS.has(chr);
  const opPx = c.px * (c.display ? (isInt ? 1.8 : 1.45) : isInt ? 1.3 : 1.1);
  const a = c.px * AXIS;
  const yOp = -a + opPx * 0.3;
  const op = glyph({ ...c, px: opPx }, chr);
  const inkTop = yOp - opPx * 0.75;
  const inkBottom = yOp + opPx * 0.15;
  const s = smaller(c);
  const subEl = mPart(e, 'sub');
  const supEl = mPart(e, 'sup');
  const sub = mVal(pr, 'subHide') === '1' || !subEl?.childElementCount ? null : list(s, subEl);
  const sup = mVal(pr, 'supHide') === '1' || !supEl?.childElementCount ? null : list(s, supEl);
  const opBox: MathBox = { w: 0, asc: -inkTop, desc: inkBottom, glyphs: [], strokes: [] };
  if (side) {
    put(opBox, op, 0, yOp);
    let w = op.w;
    if (sup) {
      const x = op.w + (isInt ? c.px * 0.05 : c.px * 0.02);
      put(opBox, sup, x, inkTop + sup.asc * 0.8);
      w = Math.max(w, x + sup.w);
    }
    if (sub) {
      const x = isInt ? op.w * 0.65 : op.w + c.px * 0.02;
      put(opBox, sub, x, inkBottom);
      w = Math.max(w, x + sub.w);
    }
    opBox.w = w;
  } else {
    const w = Math.max(op.w, sub?.w ?? 0, sup?.w ?? 0);
    put(opBox, op, (w - op.w) / 2, yOp);
    if (sup) put(opBox, sup, (w - sup.w) / 2, inkTop - c.px * 0.12 - sup.desc);
    if (sub) put(opBox, sub, (w - sub.w) / 2, inkBottom + c.px * 0.12 + sub.asc);
    opBox.w = w;
  }
  const body = list(inline(c), mPart(e, 'e'));
  return row(c, [opBox, body], [0, c.px * 0.12]);
}

/** A bracket drawn to span from `top` to `bottom`; plain size when the content is not taller than text. */
function fenceGlyph(c: Ctx, chr: string, half: number): MathBox {
  const a = c.px * AXIS;
  if (!chr) return { w: 0, asc: 0, desc: 0, glyphs: [], strokes: [] };
  if (half * 2 <= c.px * 1.15) return glyph(c, chr);
  const sy = (half * 2) / c.px;
  const sx = Math.min(1 + (sy - 1) * 0.12, 1.6);
  const w = c.measure(chr, c.px, false) * sx;
  return {
    w,
    asc: half + a,
    desc: half - a,
    glyphs: [{ x: 0, y: -a + half - c.px * DESC * sy, text: chr, px: c.px, italic: false, sx, sy }],
    strokes: [],
  };
}

function delimiter(c: Ctx, e: Element): MathBox {
  const pr = mProps(e);
  const open = mVal(pr, 'begChr') ?? '(';
  const close = mVal(pr, 'endChr') ?? ')';
  const sep = mVal(pr, 'sepChr') ?? '|';
  const parts = Array.from(e.children).filter(k => k.localName === 'e').map(k => list(c, k));
  const a = c.px * AXIS;
  const half = Math.max(c.px * 0.5, ...parts.map(p => Math.max(p.asc - a, p.desc + a)));
  const pad = c.px * 0.04;
  const boxes: MathBox[] = [fenceGlyph(c, open, half)];
  const gaps: number[] = [0];
  parts.forEach((p, k) => {
    if (k) (boxes.push(fenceGlyph(c, sep, half)), gaps.push(pad));
    boxes.push(p);
    gaps.push(pad);
  });
  boxes.push(fenceGlyph(c, close, half));
  gaps.push(pad);
  return row(c, boxes, gaps);
}

/** Rows of cells in a grid centred on the math axis; `jc` is how each column lines up. */
function grid(c: Ctx, cells: MathBox[][], jc: (col: number) => string, colGap: number): MathBox {
  const cols = Math.max(1, ...cells.map(r => r.length));
  const widths = Array.from({ length: cols }, (_, k) => Math.max(0, ...cells.map(r => r[k]?.w ?? 0)));
  const rowGap = c.px * 0.28;
  const ys: number[] = [];
  let y = 0;
  cells.forEach((r, k) => {
    const asc = Math.max(c.px * ASC, ...r.map(b => b.asc));
    if (k) y += rowGap + asc;
    ys.push(y);
    y += Math.max(c.px * DESC, ...r.map(b => b.desc));
  });
  const firstAsc = Math.max(c.px * ASC, ...(cells[0] ?? []).map(b => b.asc));
  const height = y + firstAsc;
  const shift = -c.px * AXIS - height / 2 + firstAsc;
  const out: MathBox = { w: 0, asc: 0, desc: 0, glyphs: [], strokes: [] };
  cells.forEach((r, k) => {
    let x = 0;
    r.forEach((b, col) => {
      const room = widths[col] - b.w;
      const how = jc(col);
      put(out, b, x + (how === 'left' ? 0 : how === 'right' ? room : room / 2), ys[k] + shift);
      x += widths[col] + colGap;
    });
  });
  out.w = widths.reduce((s, w) => s + w, 0) + colGap * (cols - 1);
  return out;
}

function matrix(c: Ctx, e: Element): MathBox {
  const sub = inline(c);
  const rows = Array.from(e.children)
    .filter(k => k.localName === 'mr')
    .map(mr => Array.from(mr.children).filter(k => k.localName === 'e').map(k => list(sub, k)));
  const mcs = Array.from(mPart(mProps(e), 'mcs')?.children ?? []).flatMap(mc => {
    const p = mPart(mc, 'mcPr');
    return Array.from({ length: Math.max(1, Number(mVal(p, 'count') ?? 1)) }, () => mVal(p, 'mcJc') ?? 'center');
  });
  return grid(c, rows, k => mcs[k] ?? 'center', c.px * 0.7);
}

function stacked(c: Ctx, base: MathBox, lim: MathBox, over: boolean): MathBox {
  const w = Math.max(base.w, lim.w);
  const out: MathBox = { w, asc: 0, desc: 0, glyphs: [], strokes: [] };
  put(out, base, (w - base.w) / 2, 0);
  const gap = c.px * 0.08;
  put(out, lim, (w - lim.w) / 2, over ? -base.asc - gap - lim.desc : base.desc + gap + lim.asc);
  return out;
}

function accent(c: Ctx, e: Element): MathBox {
  const chr = mVal(mProps(e), 'chr') ?? '̂';
  const base = list(inline(c), mPart(e, 'e'));
  const out: MathBox = { w: base.w, asc: base.asc, desc: base.desc, glyphs: [], strokes: [] };
  put(out, base, 0, 0);
  const top = -base.asc - c.px * 0.08;
  const cx = base.w / 2 + c.px * 0.04;
  const half = Math.min(Math.max(c.px * 0.2, base.w * 0.4), c.px * 0.6);
  const th = thick(c.px);
  if (chr === '̂' || chr === '̌') {
    const up = chr === '̂';
    out.strokes.push({ w: th, pts: [[cx - half, top + (up ? 0 : -c.px * 0.16)], [cx, top + (up ? -c.px * 0.16 : 0)], [cx + half, top + (up ? 0 : -c.px * 0.16)]] });
  } else if (chr === '̅' || chr === '̄' || chr === '¯') {
    out.strokes.push({ w: th, pts: [[cx - half, top - c.px * 0.04], [cx + half, top - c.px * 0.04]] });
  } else if (chr === '⃗' || chr === '⃑') {
    const y = top - c.px * 0.08;
    const head = c.px * 0.1;
    out.strokes.push({ w: th, pts: [[cx - half, y], [cx + half, y]] });
    out.strokes.push({ w: th, pts: [[cx + half - head, y - head * 0.7], [cx + half, y], [cx + half - head, y + head * 0.7]] });
  } else {
    const text = SPACING_ACCENTS[chr] ?? chr;
    const w = c.measure(text, c.px, false);
    out.glyphs.push({ x: cx - w / 2, y: top + c.px * 0.5, text, px: c.px, italic: false });
  }
  out.asc = Math.max(out.asc, -top + c.px * 0.22);
  return out;
}

function bar(c: Ctx, e: Element): MathBox {
  const base = list(inline(c), mPart(e, 'e'));
  const topBar = mVal(mProps(e), 'pos') === 'top';
  const th = thick(c.px);
  const y = topBar ? -base.asc - c.px * 0.1 : base.desc + c.px * 0.1;
  const out: MathBox = { w: base.w, asc: base.asc, desc: base.desc, glyphs: [], strokes: [{ w: th, pts: [[0, y], [base.w, y]] }] };
  put(out, base, 0, 0);
  if (topBar) out.asc = Math.max(out.asc, -y + th);
  else out.desc = Math.max(out.desc, y + th);
  return out;
}

function borderBox(c: Ctx, e: Element): MathBox {
  const base = list(c, mPart(e, 'e'));
  const pad = c.px * 0.1;
  const th = thick(c.px);
  const top = -base.asc - pad;
  const bottom = base.desc + pad;
  const w = base.w + pad * 2;
  const out: MathBox = { w, asc: -top + th, desc: bottom + th, glyphs: [], strokes: [{ w: th, pts: [[0, top], [w, top], [w, bottom], [0, bottom], [0, top]] }] };
  put(out, base, pad, 0);
  return out;
}

function groupChar(c: Ctx, e: Element): MathBox {
  const pr = mProps(e);
  const base = list(c, mPart(e, 'e'));
  const chr = mVal(pr, 'chr') ?? '⏟';
  const over = mVal(pr, 'pos') === 'top';
  const w0 = c.measure(chr, c.px, false) || c.px * 0.5;
  const sx = Math.max(1, base.w / w0);
  const mark: MathBox = { w: base.w, asc: c.px * 0.3, desc: c.px * 0.1, glyphs: [{ x: 0, y: c.px * 0.2, text: chr, px: c.px, italic: false, sx }], strokes: [] };
  return stacked(c, base, mark, over);
}

function node(c: Ctx, e: Element, lead: boolean): MathBox | null {
  if (e.namespaceURI !== M_NS) return e.getElementsByTagNameNS(M_NS, 'r').length ? list(c, e) : null;
  if (e.localName.endsWith('Pr')) return null;
  switch (e.localName) {
    case 'r':
      return runBox(c, e, lead);
    case 'f':
      return fraction(c, e);
    case 'sSup':
      return scripts(c, list(c, mPart(e, 'e')), null, list(smaller(c), mPart(e, 'sup')));
    case 'sSub':
      return scripts(c, list(c, mPart(e, 'e')), list(smaller(c), mPart(e, 'sub')), null);
    case 'sSubSup':
      return scripts(c, list(c, mPart(e, 'e')), list(smaller(c), mPart(e, 'sub')), list(smaller(c), mPart(e, 'sup')));
    case 'sPre':
      return scripts(c, list(c, mPart(e, 'e')), list(smaller(c), mPart(e, 'sub')), list(smaller(c), mPart(e, 'sup')), true);
    case 'rad':
      return radical(c, e);
    case 'nary':
      return nary(c, e);
    case 'd':
      return delimiter(c, e);
    case 'm':
      return matrix(c, e);
    case 'eqArr':
      return grid(c, Array.from(e.children).filter(k => k.localName === 'e').map(k => [list(c, k)]), () => 'center', 0);
    case 'func':
      return row(c, [list(c, mPart(e, 'fName')), list(c, mPart(e, 'e'))], [0, c.px * 0.17]);
    case 'limLow':
    case 'limUpp':
      return stacked(c, list(c, mPart(e, 'e')), list(smaller(c), mPart(e, 'lim')), e.localName === 'limUpp');
    case 'acc':
      return accent(c, e);
    case 'bar':
      return bar(c, e);
    case 'borderBox':
      return borderBox(c, e);
    case 'groupChr':
      return groupChar(c, e);
    case 'phant': {
      const b = list(c, mPart(e, 'e'));
      return mVal(mProps(e), 'show') === '0' ? { ...b, glyphs: [], strokes: [] } : b;
    }
    default:
      return list(c, e);
  }
}

const cache = new WeakMap<Element, Map<number, MathBox>>();

/**
 * Lays out an m:oMath or m:oMathPara at a font size in pixels. An m:oMathPara is set in display
 * style (larger operators, limits under and over); its equations stack, centred.
 */
export function layoutMath(e: Element, px: number, measure: MathMeasure = measureMath): MathBox {
  const memo = measure === measureMath ? cache.get(e) : undefined;
  const hit = memo?.get(px);
  if (hit) return hit;
  const display = e.localName === 'oMathPara';
  const c: Ctx = { px, base: px, display, measure };
  let box: MathBox;
  if (display) {
    const lines = Array.from(e.children).filter(k => k.localName === 'oMath').map(k => list(c, k));
    box = lines.length === 1 ? lines[0] : stack(c, lines);
  } else box = list(c, e);
  if (measure === measureMath) {
    if (!memo) cache.set(e, new Map([[px, box]]));
    else memo.set(px, box);
  }
  return box;
}

function stack(c: Ctx, lines: MathBox[]): MathBox {
  const w = Math.max(0, ...lines.map(l => l.w));
  const out: MathBox = { w, asc: 0, desc: 0, glyphs: [], strokes: [] };
  let y = 0;
  lines.forEach((l, k) => {
    if (k) y += lines[k - 1].desc + c.px * 0.4 + l.asc;
    put(out, l, (w - l.w) / 2, y);
  });
  return out;
}

/**
 * How a paragraph that holds only display equations lines up (m:oMathParaPr/m:jc, centred by
 * default); null when it has other content. Left and right are the page's sides, whatever the
 * paragraph's direction.
 */
export function displayMathAlign(inlines: readonly Inline[], bidi: boolean): 'start' | 'center' | 'end' | null {
  let para: Element | null = null;
  for (const i of inlines) {
    if (i.kind === 'sym' && i.run.localName === 'oMathPara') para ??= i.run;
    else if (i.kind === 'text' ? i.text.trim() : i.kind !== 'hidden' && i.kind !== 'anchor') return null;
  }
  if (!para) return null;
  const jc = mVal(mPart(para, 'oMathParaPr'), 'jc');
  if (jc === 'left') return bidi ? 'end' : 'start';
  if (jc === 'right') return bidi ? 'start' : 'end';
  return 'center';
}
