/**
 * Radar, stock, bubble and surface charts (ECMA-376 Part 1, 21.2.2: radarChart, stockChart,
 * bubbleChart, surfaceChart and surface3DChart), drawn from the cached values. A surface is drawn
 * from above as a colour map of its value bands, as a contour chart shows it; 3D bubbles are flat.
 */
import { accentColor, Axis, ChartModel, Plot, Series } from './chart-model';
import { Box, Canvas, formatNumber, GRID, labelText, lineColor, lineWidth, marker, measure, niceScale, Scale, seriesColor, stroke, ticksOf } from './chart-kit';
import { fillAttr, Paint, Theme } from './drawing-color';

const axesOf = (m: ChartModel, p: Plot) => p.axIds.map((id) => m.axes.get(id)).filter((a): a is Axis => !!a);
const values = (p: Plot) => p.series.flatMap((s) => s.vals.filter((v): v is number => v !== null && Number.isFinite(v)));

// ---- radar ----

export function drawRadar(c: Canvas, m: ChartModel, p: Plot, box: Box, theme: Theme, px: number) {
  const axes = axesOf(m, p);
  const catAx = axes.find((a) => a.isCategory);
  const valAx = axes.find((a) => !a.isCategory);
  const n = Math.max(1, ...p.series.map((s) => Math.max(s.vals.length, s.cats.length)));
  const cats = p.series.find((s) => s.cats.length)?.cats ?? [];
  const showCats = !!catAx && !catAx.deleted && catAx.labels;
  const widest = showCats ? Math.max(0, ...cats.map((s) => measure(s, px, c.font))) : 0;
  const radius = Math.min(box.w / 2 - Math.min(widest, box.w * 0.25) - px * 0.6, box.h / 2 - px * 1.8);
  if (radius < 8) return;
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const list = values(p);
  let lo = Math.min(0, ...list);
  const hi = Math.max(0, ...list);
  if (lo === hi) lo = hi - 1;
  const vs = niceScale(lo, hi, valAx, Math.max(2, Math.floor(radius / (px * 2.2))));
  const ticks = ticksOf(vs);
  const r = (v: number) => (Math.min(Math.max(v, vs.lo), vs.hi) - vs.lo) / (vs.hi - vs.lo || 1) * radius;
  const angle = (i: number) => -Math.PI / 2 + (i * Math.PI * 2) / n;
  const at = (i: number, v: number): [number, number] => [cx + r(v) * Math.cos(angle(i)), cy + r(v) * Math.sin(angle(i))];
  const ring = (v: number) => Array.from({ length: n }, (_, i) => at(i, v)).map(([x, y], j) => `${j ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('') + 'Z';
  if (m.plotFill) c.path(ring(vs.hi), fillAttr(m.plotFill));
  if (!valAx || valAx.grid) for (const t of ticks) if (t > vs.lo) c.path(ring(t), `fill="none" stroke="${GRID}" stroke-width="1"`);
  for (let i = 0; i < n; i++) c.line(cx, cy, ...at(i, vs.hi), GRID);
  if (valAx && !valAx.deleted && valAx.labels) {
    const fmt = valAx.format ?? p.series[0]?.format ?? 'General';
    for (const t of ticks) c.text(cx - px * 0.3, cy - r(t), formatNumber(t, fmt), px, 'end');
  }
  if (showCats) {
    cats.forEach((s, i) => {
      const a = angle(i);
      const cos = Math.cos(a);
      const anchor = Math.abs(cos) < 0.2 ? 'middle' : cos > 0 ? 'start' : 'end';
      c.text(cx + (radius + px * 0.5) * cos, cy + (radius + px * 1.1) * Math.sin(a), s, px, anchor);
    });
  }
  const filled = p.radarStyle === 'filled';
  p.series.forEach((s, k) => {
    const pts = s.vals.map((v, i) => (v === null ? null : at(i, v)));
    const known = pts.filter((q): q is [number, number] => !!q);
    if (!known.length) return;
    const d = known.map(([x, y], j) => `${j ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('') + 'Z';
    if (filled) c.path(d, `${fillAttr(seriesColor(s, k, theme))} ${s.line?.paint ? stroke(s.line.paint, lineWidth(s, 1)) : ''}`);
    else {
      const colour = lineColor(s, k, theme);
      if (colour) c.path(d, `fill="none" ${stroke(colour, lineWidth(s, 2.25))} stroke-linejoin="round"`);
      const symbol = s.marker ?? (p.markers ? 'circle' : 'none');
      if (symbol !== 'none') for (const [x, y] of known) marker(c, x, y, symbol, s.markerFill ?? colour ?? accentColor(k, theme), Math.max(px * 0.55, 5));
    }
    if (s.labels) pts.forEach((q, i) => q && c.text(q[0], q[1] - px * 0.8, labelText(s.labels!, s, i, s.vals[i]!, null), px));
  });
}

// ---- stock ----

/** High-low lines and up/down bars; the series lines and markers are drawn as a line chart after. */
export function drawStockBars(c: Canvas, p: Plot, catPos: (i: number) => number, valPos: (v: number) => number, band: number, nCats: number) {
  const s = p.series;
  for (let i = 0; i < nCats; i++) {
    const vals = s.map((x) => x.vals[i]).filter((v): v is number => v !== null && v !== undefined);
    if (!vals.length) continue;
    const x = catPos(i);
    if (p.hiLow && p.hiLow.paint !== null) {
      c.line(x, valPos(Math.max(...vals)), x, valPos(Math.min(...vals)), p.hiLow.paint?.color ?? '#000000', Math.max(p.hiLow.width / 9525, 0.75));
    }
    const open = s[0]?.vals[i];
    const close = s[s.length - 1]?.vals[i];
    if (!p.upDown || s.length < 4 || open === null || open === undefined || close === null || close === undefined) continue;
    const up = close >= open;
    const w = band / (1 + p.upDown.gap / 100);
    const fill = up ? (p.upDown.up === undefined ? { color: '#ffffff', alpha: 1 } : p.upDown.up) : p.upDown.down === undefined ? { color: '#000000', alpha: 1 } : p.upDown.down;
    const line = up ? p.upDown.upLine : p.upDown.downLine;
    const edge = line?.paint === undefined ? { color: '#000000', alpha: 1 } : line.paint;
    c.rect(x - w / 2, valPos(Math.max(open, close)), w, Math.max(valPos(Math.min(open, close)) - valPos(Math.max(open, close)), 0.75), fill, stroke(edge, 0.75));
  }
}

// ---- bubble ----

export function drawBubbles(c: Canvas, p: Plot, theme: Theme, k0: number, xPos: (x: number) => number, valPos: (v: number) => number, inner: Box, px: number) {
  const all = p.series.flatMap((s) => s.sizes.filter((v): v is number => v !== null).map(Math.abs));
  const biggest = Math.max(0, ...all) || 1;
  const maxR = (Math.min(inner.w, inner.h) * 0.25 * (p.bubbleScale / 100)) / 2;
  p.series.forEach((s, k) => {
    const bubbles: { x: number; y: number; r: number; i: number; neg: boolean }[] = [];
    s.vals.forEach((v, i) => {
      const size = s.sizes[i];
      if (v === null || size === null || size === undefined || (size < 0 && !p.showNegBubbles) || size === 0) return;
      const f = Math.abs(size) / biggest;
      bubbles.push({ x: xPos(s.xs?.[i] ?? i + 1), y: valPos(v), r: maxR * (p.sizeRepresents === 'w' ? f : Math.sqrt(f)), i, neg: size < 0 });
    });
    // Larger bubbles first, so smaller ones stay visible on top.
    bubbles.sort((a, b) => b.r - a.r);
    for (const b of bubbles) {
      const fill = s.points.get(b.i) ?? (p.vary ? accentColor(b.i, theme) : seriesColor(s, k0 + k, theme));
      const edge = s.line?.paint === undefined ? (b.neg ? fill : null) : s.line.paint;
      c.parts.push(`<circle cx="${b.x.toFixed(2)}" cy="${b.y.toFixed(2)}" r="${b.r.toFixed(2)}" ${b.neg ? 'fill="#ffffff"' : fillAttr(fill)} ${stroke(edge, lineWidth(s, 1))}/>`);
      if (s.labels) c.text(b.x, b.y, labelText(s.labels, s, b.i, s.vals[b.i]!, null), px);
    }
  });
}

/** Room around the bubbles: the value range grows so the largest bubble stays inside the plot. */
export const bubblePad = (lo: number, hi: number) => {
  const pad = (hi - lo || Math.abs(hi) || 1) * 0.12;
  return [lo - pad, hi + pad] as const;
};

// ---- surface ----

export interface SurfaceBands {
  scale: Scale;
  ticks: number[];
  colours: Paint[];
  labels: string[];
}

/** Value bands of a surface chart: one colour per interval of the value axis, as its legend lists them. */
export function surfaceBands(m: ChartModel, p: Plot, theme: Theme, ticks = 6): SurfaceBands {
  const valAx = axesOf(m, p).find((a) => a.type === 'valAx');
  const list = values(p);
  const scale = niceScale(Math.min(...list), Math.max(...list), valAx, ticks);
  const t = ticksOf(scale);
  const fmt = valAx?.format ?? p.series[0]?.format ?? 'General';
  const colours = t.slice(1).map((_, k) => p.bands.get(k) ?? accentColor(k, theme));
  const labels = t.slice(1).map((v, k) => `${formatNumber(t[k], fmt)}-${formatNumber(v, fmt)}`);
  return { scale, ticks: t, colours, labels };
}

export function drawSurface(c: Canvas, m: ChartModel, p: Plot, box: Box, theme: Theme, px: number) {
  const axes = axesOf(m, p);
  const catAx = axes.find((a) => a.isCategory);
  const serAx = axes.find((a) => a.type === 'serAx');
  const rows = p.series;
  const cols = Math.max(1, ...rows.map((s) => s.vals.length));
  const cats = rows.find((s) => s.cats.length)?.cats ?? [];
  const names = rows.map((s, j) => s.name || `Series${j + 1}`);
  const bands = surfaceBands(m, p, theme);
  let inner: Box = { ...box };
  if (!serAx || (!serAx.deleted && serAx.labels)) {
    const w = Math.min(Math.max(0, ...names.map((s) => measure(s, px, c.font))) + px * 0.6, box.w * 0.3);
    inner = { ...inner, x: inner.x + w, w: inner.w - w };
  }
  const showCats = !catAx || (!catAx.deleted && catAx.labels);
  if (showCats) inner = { ...inner, h: inner.h - px * 1.6 };
  if (inner.w < 8 || inner.h < 8 || !rows.length) return;
  const nx = Math.max(cols - 1, 1);
  const ny = Math.max(rows.length - 1, 1);
  const z = (i: number, j: number) => rows[Math.min(j, rows.length - 1)].vals[Math.min(i, cols - 1)] ?? null;
  // Value at a fraction of the grid, interpolated between the four corners of its cell.
  const valueAt = (fx: number, fy: number): number | null => {
    const gx = Math.min(fx * nx, nx - 1e-9);
    const gy = Math.min(fy * ny, ny - 1e-9);
    const i = Math.floor(gx);
    const j = Math.floor(gy);
    const q = [z(i, j), z(i + 1, j), z(i, j + 1), z(i + 1, j + 1)];
    if (q.some((v) => v === null)) return null;
    const [a, b, d, e] = q as number[];
    const u = gx - i;
    const v = gy - j;
    return a * (1 - u) * (1 - v) + b * u * (1 - v) + d * (1 - u) * v + e * u * v;
  };
  const { lo, step } = bands.scale;
  const last = Math.max(bands.colours.length - 1, 0);
  const bandOf = (v: number) => Math.min(Math.max(Math.floor((v - lo) / (step || 1)), 0), last);
  // A fine grid of interpolated values, about three pixels a step, so band edges look smooth.
  // At most about 600 steps a side, whatever the category and series counts.
  const gx = Math.min(nx * Math.min(Math.max(Math.ceil(inner.w / nx / 3), 2), 60), Math.max(600, nx));
  const gy = Math.min(ny * Math.min(Math.max(Math.ceil(inner.h / ny / 3), 2), 60), Math.max(600, ny));
  const vtx: (number | null)[][] = Array.from({ length: gy + 1 }, (_, y) => Array.from({ length: gx + 1 }, (_, x) => valueAt(x / gx, y / gy)));
  const cw = inner.w / gx;
  const ch = inner.h / gy;
  // Grid rows count up from the first series at the bottom.
  const X = (x: number) => inner.x + x * cw;
  const Y = (y: number) => inner.y + inner.h - y * ch;
  if (!p.wireframe) {
    // Crisp edges: antialiased neighbours would leave hairline seams between the strips.
    c.parts.push('<g shape-rendering="crispEdges">');
    for (let y = 0; y < gy; y++) {
      for (let x = 0; x < gx; ) {
        const band = (i: number) => {
          const q = [vtx[y][i], vtx[y][i + 1], vtx[y + 1][i], vtx[y + 1][i + 1]];
          return q.some((v) => v === null) ? -1 : bandOf((q as number[]).reduce((s, v) => s + v, 0) / 4);
        };
        const k = band(x);
        let end = x + 1;
        while (end < gx && band(end) === k) end++;
        if (k >= 0) c.rect(X(x), Y(y + 1), (end - x) * cw + 0.3, ch + 0.3, bands.colours[k]);
        x = end;
      }
    }
    c.parts.push('</g>');
  } else {
    // Wireframe: contour lines where the values cross each band boundary (marching squares).
    bands.ticks.slice(1, -1).forEach((t, k) => {
      let d = '';
      for (let y = 0; y < gy; y++) {
        for (let x = 0; x < gx; x++) {
          const corners: [number, number, number | null][] = [[x, y, vtx[y][x]], [x + 1, y, vtx[y][x + 1]], [x + 1, y + 1, vtx[y + 1][x + 1]], [x, y + 1, vtx[y + 1][x]]];
          if (corners.some((q) => q[2] === null)) continue;
          const hits: [number, number][] = [];
          for (let e = 0; e < 4; e++) {
            const [x1, y1, v1] = corners[e] as [number, number, number];
            const [x2, y2, v2] = corners[(e + 1) % 4] as [number, number, number];
            if (v1 < t === v2 < t) continue;
            const f = (t - v1) / (v2 - v1);
            hits.push([X(x1 + (x2 - x1) * f), Y(y1 + (y2 - y1) * f)]);
          }
          for (let h = 0; h + 1 < hits.length; h += 2) d += `M${hits[h][0].toFixed(1)} ${hits[h][1].toFixed(1)}L${hits[h + 1][0].toFixed(1)} ${hits[h + 1][1].toFixed(1)}`;
        }
      }
      if (d) c.path(d, `fill="none" ${stroke(bands.colours[k + 1], 1.5)} stroke-linecap="round"`);
    });
  }
  c.rect(inner.x, inner.y, inner.w, inner.h, null, `stroke="${GRID}" stroke-width="1"`);
  if (showCats) {
    const step = Math.max(1, Math.ceil((Math.max(0, ...cats.map((s) => measure(s, px, c.font))) + px * 0.5) / (inner.w / nx)));
    cats.forEach((s, i) => {
      if (i % step) return;
      const x = inner.x + (cols > 1 ? (i / nx) * inner.w : inner.w / 2);
      c.text(x, inner.y + inner.h + px * 0.8, s, px, cols > 1 && i === 0 ? 'start' : cols > 1 && i === cols - 1 ? 'end' : 'middle');
    });
  }
  if (!serAx || (!serAx.deleted && serAx.labels)) {
    names.forEach((s, j) => c.text(inner.x - px * 0.3, inner.y + inner.h - (rows.length > 1 ? (j / ny) * inner.h : inner.h / 2), s, px, 'end'));
  }
}

/** The colour a legend shows for a stock series, which usually has markers and no line. */
export const stockPaint = (s: Series, k: number, theme: Theme): Paint => lineColor(s, k, theme) ?? s.markerFill ?? accentColor(k, theme);
