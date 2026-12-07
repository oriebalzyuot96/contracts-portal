/**
 * Draws a DrawingML chart as SVG: bar and column (clustered, stacked, percent), line, area, pie,
 * doughnut, scatter, radar, stock, bubble and surface, with title, legend, axes, gridlines and data labels.
 */
import { accentColor, Axis, ChartKind, ChartModel, Plot, readChart, Series } from './chart-model';
import { Box, Canvas, formatNumber, GRID, INK, labelText, lineColor, lineWidth, marker, measure, niceScale, PT, seriesColor, stroke, ticksOf } from './chart-kit';
import { escapeXml, fillAttr, Paint, readTheme, Theme } from './drawing-color';
import { bubblePad, drawBubbles, drawRadar, drawStockBars, drawSurface, stockPaint, surfaceBands } from './chart-more';

function drawPie(c: Canvas, plot: Plot, box: Box, theme: Theme, px: number) {
  const cx = box.x + box.w / 2;
  const cy = box.y + box.h / 2;
  const radius = Math.max(Math.min(box.w, box.h) / 2 - 4, 4);
  const rings = plot.kind === ChartKind.Doughnut ? plot.series : plot.series.slice(0, 1);
  const hole = plot.kind === ChartKind.Doughnut ? Math.min(Math.max(plot.hole, 10), 90) / 100 : 0;
  const ringW = (radius * (1 - hole)) / Math.max(rings.length, 1);
  rings.forEach((s, ring) => {
    const outer = radius - ring * ringW;
    const inner = Math.max(outer - ringW, 0) * (plot.kind === ChartKind.Doughnut ? 1 : 0);
    const vals = s.vals.map((v) => Math.max(v ?? 0, 0));
    const total = vals.reduce((a, b) => a + b, 0);
    if (!total) return;
    let a = ((plot.firstAngle - 90) * Math.PI) / 180;
    const edge = s.line?.paint === undefined ? { color: '#ffffff', alpha: 1 } : s.line.paint;
    vals.forEach((v, i) => {
      if (!v) return;
      const sweep = (v / total) * Math.PI * 2;
      const b = a + sweep;
      const big = sweep > Math.PI ? 1 : 0;
      const pt = (r: number, t: number) => `${(cx + r * Math.cos(t)).toFixed(2)} ${(cy + r * Math.sin(t)).toFixed(2)}`;
      const full = sweep >= Math.PI * 2 - 1e-6;
      let d: string;
      if (full) d = `M${pt(outer, a)}A${outer} ${outer} 0 1 1 ${pt(outer, a + Math.PI)}A${outer} ${outer} 0 1 1 ${pt(outer, a)}Z` + (inner ? `M${pt(inner, a)}A${inner} ${inner} 0 1 0 ${pt(inner, a + Math.PI)}A${inner} ${inner} 0 1 0 ${pt(inner, a)}Z` : '');
      else if (inner) d = `M${pt(outer, a)}A${outer} ${outer} 0 ${big} 1 ${pt(outer, b)}L${pt(inner, b)}A${inner} ${inner} 0 ${big} 0 ${pt(inner, a)}Z`;
      else d = `M${cx.toFixed(2)} ${cy.toFixed(2)}L${pt(outer, a)}A${outer} ${outer} 0 ${big} 1 ${pt(outer, b)}Z`;
      const fill = s.points.get(i) ?? (plot.vary ? accentColor(i, theme) : seriesColor(s, ring, theme));
      c.path(d, `${fillAttr(fill)} ${stroke(edge, 1)} fill-rule="evenodd"`);
      if (s.labels) {
        const mid = a + sweep / 2;
        const r = s.labels.pos === 'outEnd' ? outer + px : inner ? (inner + outer) / 2 : outer * 0.65;
        const text = labelText(s.labels, s, i, v, v / total);
        const anchor = s.labels.pos === 'outEnd' ? (Math.cos(mid) >= 0 ? 'start' : 'end') : 'middle';
        c.text(cx + r * Math.cos(mid), cy + r * Math.sin(mid), text, px, anchor, s.labels.pos === 'outEnd' ? INK : '#ffffff');
      }
      a = b;
    });
  });
}

function drawAxes(c: Canvas, m: ChartModel, theme: Theme, box: Box, px: number) {
  const plots = m.plots.filter((p) => p.kind !== ChartKind.Pie && p.kind !== ChartKind.Doughnut);
  const first = plots[0];
  const axes = first.axIds.map((id) => m.axes.get(id)).filter((a): a is Axis => !!a);
  const bubble = first.kind === ChartKind.Bubble;
  const scatter = first.kind === ChartKind.Scatter || bubble;
  const catAx = scatter ? axes.find((a) => a.pos === 'b' || a.pos === 't') : axes.find((a) => a.isCategory);
  const valAx = axes.find((a) => a !== catAx);
  const horizontal = first.kind === ChartKind.Bar && first.horizontal;
  const between = scatter ? false : first.kind === ChartKind.Area ? (valAx?.between ?? false) : (valAx?.between ?? true);
  const nCats = Math.max(1, ...plots.flatMap((p) => p.series.map((s) => Math.max(s.vals.length, s.cats.length))));
  const cats = plots.flatMap((p) => p.series).find((s) => s.cats.length)?.cats ?? [];

  // Value range, with stacks and percentages.
  let lo = Infinity;
  let hi = -Infinity;
  let percent = false;
  for (const p of plots) {
    const stacked = p.grouping === 'stacked' || p.grouping === 'percentStacked';
    if (p.grouping === 'percentStacked') percent = true;
    for (let i = 0; i < nCats; i++) {
      let pos = 0;
      let neg = 0;
      let sum = 0;
      for (const s of p.series) sum += Math.abs(s.vals[i] ?? 0);
      for (const s of p.series) {
        let v = s.vals[i];
        if (v === null || v === undefined) continue;
        if (p.grouping === 'percentStacked') v = sum ? v / sum : 0;
        if (stacked) {
          if (v >= 0) pos += v;
          else neg += v;
          hi = Math.max(hi, pos);
          lo = Math.min(lo, neg);
        } else {
          hi = Math.max(hi, v);
          lo = Math.min(lo, v);
        }
      }
    }
  }
  // Bars and areas grow from zero; lines start at zero unless their values sit far above it.
  if (!scatter && (plots.some((p) => p.kind === ChartKind.Bar || p.kind === ChartKind.Area) || (lo >= 0 && lo < hi / 2))) {
    lo = Math.min(lo, 0);
    hi = Math.max(hi, 0);
  }
  const valFmt = valAx?.format ?? (percent ? '0%' : first.series[0]?.format ?? 'General');
  const valLen = horizontal ? box.w : box.h;
  if (bubble) [lo, hi] = bubblePad(lo, hi);
  const vs = niceScale(lo, hi, valAx, Math.max(2, Math.floor(valLen / (px * (horizontal ? 6 : 3.2)))));
  const vTicks = ticksOf(vs);
  const xs = scatter ? plots.flatMap((p) => p.series.flatMap((s) => (s.xs ?? s.vals).map((x, i) => (s.xs ? (x ?? i + 1) : i + 1)))) : [];
  const xRange = bubble ? bubblePad(Math.min(...xs), Math.max(...xs)) : [Math.min(...xs), Math.max(...xs)];
  const hs = scatter ? niceScale(xRange[0], xRange[1], catAx, Math.max(2, Math.floor(box.w / (px * 6)))) : null;

  // Room for tick labels and axis titles.
  const valLabels = valAx && !valAx.deleted && valAx.labels ? vTicks.map((t) => formatNumber(t, valFmt)) : [];
  const catLabels = catAx && !catAx.deleted && catAx.labels ? (hs ? ticksOf(hs).map((t) => formatNumber(t, catAx.format ?? 'General')) : cats) : [];
  const valRight = valAx?.pos === 'r' || valAx?.pos === 't';
  let inner: Box = { ...box };
  const widest = (list: string[]) => Math.max(0, ...list.map((s) => measure(s, px, c.font)));
  const cut = (side: 'l' | 'r' | 't' | 'b', size: number) => {
    if (side === 'l') inner = { ...inner, x: inner.x + size, w: inner.w - size };
    else if (side === 'r') inner = { ...inner, w: inner.w - size };
    else if (side === 't') inner = { ...inner, y: inner.y + size, h: inner.h - size };
    else inner = { ...inner, h: inner.h - size };
  };
  const vertLabels = horizontal ? catLabels : valLabels;
  const horizLabels = horizontal ? valLabels : catLabels;
  const vertSide = horizontal ? (catAx?.pos === 'r' ? 'r' : 'l') : valRight ? 'r' : 'l';
  if (vertLabels.length) cut(vertSide, Math.min(widest(vertLabels) + px * 0.6, box.w * 0.4));
  if (horizLabels.length) cut('b', px * 1.6);
  const vertTitle = horizontal ? catAx?.title : valAx?.title;
  const horizTitle = horizontal ? valAx?.title : catAx?.title;
  if (vertTitle) cut(vertSide === 'r' ? 'r' : 'l', px * 1.6);
  if (horizTitle) cut('b', px * 1.6);
  if (inner.w < 8 || inner.h < 8) return;
  if (m.plotFill) c.rect(inner.x, inner.y, inner.w, inner.h, m.plotFill);

  const valPos = (v: number) => {
    let f = (v - vs.lo) / (vs.hi - vs.lo || 1);
    if (valAx?.reversed) f = 1 - f;
    return horizontal ? inner.x + f * inner.w : inner.y + inner.h - f * inner.h;
  };
  const catLen = horizontal ? inner.h : inner.w;
  const band = between ? catLen / nCats : catLen / Math.max(nCats - 1, 1);
  const catPos = (i: number) => {
    const f = between ? (i + 0.5) * band : i * band;
    const along = catAx?.reversed ? catLen - f : f;
    return horizontal ? inner.y + inner.h - along : inner.x + along;
  };
  const xPos = (x: number) => {
    let f = (x - hs!.lo) / (hs!.hi - hs!.lo || 1);
    if (catAx?.reversed) f = 1 - f;
    return inner.x + f * inner.w;
  };

  // Gridlines and value labels.
  for (const t of vTicks) {
    const p = valPos(t);
    if (valAx?.grid) horizontal ? c.line(p, inner.y, p, inner.y + inner.h, GRID) : c.line(inner.x, p, inner.x + inner.w, p, GRID);
  }
  if (hs && catAx?.grid) for (const t of ticksOf(hs)) c.line(xPos(t), inner.y, xPos(t), inner.y + inner.h, GRID);
  valLabels.forEach((s, i) => {
    const p = valPos(vTicks[i]);
    if (horizontal) c.text(p, inner.y + inner.h + px * 0.8, s, px);
    else c.text(valRight ? inner.x + inner.w + px * 0.3 : inner.x - px * 0.3, p, s, px, valRight ? 'start' : 'end');
  });
  if (hs) {
    ticksOf(hs).forEach((t, i) => c.text(xPos(t), inner.y + inner.h + px * 0.8, catLabels[i] ?? '', px));
  } else if (catLabels.length) {
    const room = Math.max(band, 1);
    const step = horizontal ? Math.max(1, Math.ceil((px * 1.2) / room)) : Math.max(1, Math.ceil((widest(catLabels) + px * 0.5) / room));
    catLabels.forEach((s, i) => {
      if (i % step) return;
      const p = catPos(i);
      if (horizontal) c.text(vertSide === 'r' ? inner.x + inner.w + px * 0.3 : inner.x - px * 0.3, p, s, px, vertSide === 'r' ? 'start' : 'end');
      else c.text(p, inner.y + inner.h + px * 0.8, s, px, between ? 'middle' : i === 0 ? 'start' : i === catLabels.length - 1 ? 'end' : 'middle');
    });
  }
  if (horizTitle) c.text(inner.x + inner.w / 2, box.y + box.h - px * 0.7, horizTitle, px, 'middle', INK, 'font-weight="bold"');
  if (vertTitle) {
    const x = vertSide === 'r' ? box.x + box.w - px * 0.7 : box.x + px * 0.7;
    const y = inner.y + inner.h / 2;
    c.text(x, y, vertTitle, px, 'middle', INK, `font-weight="bold" transform="rotate(-90 ${x.toFixed(2)} ${y.toFixed(2)})"`);
  }
  // The category axis line sits where the values cross zero.
  const zero = valPos(Math.min(Math.max(0, vs.lo), vs.hi));
  const axisColour = catAx?.line?.paint === null ? null : catAx?.line?.paint?.color ?? '#bfbfbf';
  if (axisColour && catAx && !catAx.deleted) horizontal ? c.line(zero, inner.y, zero, inner.y + inner.h, axisColour) : c.line(inner.x, zero, inner.x + inner.w, zero, axisColour);
  if (valAx?.line?.paint && !valAx.deleted) {
    const at = horizontal ? inner.y + inner.h : valRight ? inner.x + inner.w : inner.x;
    horizontal ? c.line(inner.x, at, inner.x + inner.w, at, valAx.line.paint.color) : c.line(at, inner.y, at, inner.y + inner.h, valAx.line.paint.color);
  }

  let k = 0;
  for (const p of plots) {
    if (p.kind === ChartKind.Bar) drawBars(c, p, theme, k, { valPos, catPos, band, horizontal, nCats, px });
    else if (p.kind === ChartKind.Bubble) drawBubbles(c, p, theme, k, xPos, valPos, inner, px);
    else if (p.kind === ChartKind.Stock) {
      drawStockBars(c, p, catPos, valPos, band, nCats);
      drawLines(c, p, theme, k, (_, i) => catPos(i), valPos, nCats, px, false);
    }
    else if (p.kind === ChartKind.Scatter) drawLines(c, p, theme, k, (s, i) => xPos(s.xs?.[i] ?? i + 1), valPos, nCats, px, false);
    else drawLines(c, p, theme, k, (_, i) => catPos(i), valPos, nCats, px, p.kind === ChartKind.Area);
    k += p.series.length;
  }
}

interface BarGeometry {
  valPos: (v: number) => number;
  catPos: (i: number) => number;
  band: number;
  horizontal: boolean;
  nCats: number;
  px: number;
}

function drawBars(c: Canvas, p: Plot, theme: Theme, k0: number, g: BarGeometry) {
  const n = p.series.length;
  const stacked = p.grouping === 'stacked' || p.grouping === 'percentStacked';
  const ov = stacked ? 1 : Math.min(Math.max(p.overlap / 100, -1), 1);
  const slots = stacked ? 1 : n - (n - 1) * ov;
  const barW = g.band / (slots + p.gap / 100);
  const groupW = barW * slots;
  for (let i = 0; i < g.nCats; i++) {
    let pos = 0;
    let neg = 0;
    const sum = p.series.reduce((a, s) => a + Math.abs(s.vals[i] ?? 0), 0);
    p.series.forEach((s, k) => {
      const raw = s.vals[i];
      if (raw === null || raw === undefined) return;
      const v = p.grouping === 'percentStacked' ? (sum ? raw / sum : 0) : raw;
      let base = 0;
      if (stacked) {
        base = v >= 0 ? pos : neg;
        if (v >= 0) pos += v;
        else neg += v;
      }
      const offset = stacked ? -groupW / 2 : -groupW / 2 + k * barW * (1 - ov);
      const centre = g.catPos(i);
      const a = g.valPos(base);
      const b = g.valPos(base + v);
      const fill = s.points.get(i) ?? (p.vary && n === 1 ? accentColor(i, theme) : seriesColor(s, k0 + k, theme));
      const outline = s.line?.paint ? stroke(s.line.paint, lineWidth(s, 1)) : '';
      if (g.horizontal) c.rect(Math.min(a, b), centre + offset, Math.abs(b - a), barW, fill, outline);
      else c.rect(centre + offset, Math.min(a, b), barW, Math.abs(b - a), fill, outline);
      if (s.labels) {
        const text = labelText(s.labels, s, i, raw, p.grouping === 'percentStacked' ? v : null);
        const inside = stacked || ['ctr', 'inEnd', 'inBase'].includes(s.labels.pos ?? '');
        const mid = centre + offset + barW / 2;
        const sign = v >= 0 ? 1 : -1;
        if (g.horizontal) {
          const x = inside ? (a + b) / 2 : b + sign * g.px * 0.3;
          c.text(x, mid, text, g.px, inside ? 'middle' : sign > 0 ? 'start' : 'end', inside ? '#ffffff' : INK);
        } else {
          const y = inside ? (a + b) / 2 : b - sign * g.px * 0.7;
          c.text(mid, y, text, g.px, 'middle', inside ? '#ffffff' : INK);
        }
      }
    });
  }
}

function drawLines(c: Canvas, p: Plot, theme: Theme, k0: number, at: (s: Series, i: number) => number, valPos: (v: number) => number, nCats: number, px: number, area: boolean) {
  const stacked = p.grouping === 'stacked' || p.grouping === 'percentStacked';
  const below = new Array<number>(nCats).fill(0);
  const sums = Array.from({ length: nCats }, (_, i) => p.series.reduce((a, s) => a + Math.abs(s.vals[i] ?? 0), 0));
  p.series.forEach((s, k) => {
    const pts: [number, number, number, number][] = [];
    const base = [...below];
    for (let i = 0; i < s.vals.length; i++) {
      const raw = s.vals[i];
      if (raw === null || raw === undefined) continue;
      let v = p.grouping === 'percentStacked' ? (sums[i] ? raw / sums[i] : 0) : raw;
      if (stacked) {
        v += below[i] ?? 0;
        below[i] = v;
      }
      pts.push([at(s, i), valPos(v), i, raw]);
    }
    if (!pts.length) return;
    const colour = area ? seriesColor(s, k0 + k, theme) : lineColor(s, k0 + k, theme);
    const d = pts.map(([x, y], j) => `${j ? 'L' : 'M'}${x.toFixed(2)} ${y.toFixed(2)}`).join('');
    if (area) {
      const back = [...pts].reverse().map(([x, , i]) => `L${x.toFixed(2)} ${valPos(stacked ? base[i] : 0).toFixed(2)}`).join('');
      c.path(`${d}${back}Z`, `${fillAttr(colour)} ${s.line?.paint ? stroke(s.line.paint, lineWidth(s, 1)) : ''}`);
    } else if (colour) {
      c.path(d, `fill="none" ${stroke(colour, lineWidth(s, 3))} stroke-linejoin="round" stroke-linecap="round"`);
    }
    const symbol = s.marker ?? (p.markers ? 'circle' : 'none');
    if (!area && symbol !== 'none') {
      const fill = s.markerFill ?? colour ?? accentColor(k0 + k, theme);
      for (const [x, y] of pts) marker(c, x, y, symbol, fill, Math.max(px * 0.55, 5));
    }
    if (s.labels) {
      for (const [x, y, i, raw] of pts) c.text(x, area ? y + px * 0.8 : y - px * 0.8, labelText(s.labels, s, i, raw, null), px);
    }
  });
}

interface LegendEntry {
  label: string;
  paint: Paint | null;
  line: boolean;
}

function legendEntries(m: ChartModel, theme: Theme): LegendEntry[] {
  const p = m.plots[0];
  if (p.kind === ChartKind.Surface) {
    const b = surfaceBands(m, p, theme);
    return b.labels.map((label, i) => ({ label, paint: b.colours[i], line: false }));
  }
  if ((p.kind === ChartKind.Pie || p.kind === ChartKind.Doughnut || (p.vary && p.series.length === 1)) && p.series[0]) {
    const s = p.series[0];
    return s.cats.map((label, i) => ({ label, paint: s.points.get(i) ?? accentColor(i, theme), line: false }));
  }
  let k = 0;
  return m.plots.flatMap((pl) => pl.series.map((s) => {
    const isLine = pl.kind === ChartKind.Line || pl.kind === ChartKind.Scatter || pl.kind === ChartKind.Stock || (pl.kind === ChartKind.Radar && pl.radarStyle !== 'filled');
    const paint = pl.kind === ChartKind.Stock ? stockPaint(s, k, theme) : isLine ? lineColor(s, k, theme) ?? accentColor(k, theme) : seriesColor(s, k, theme);
    const entry = { label: s.name || `Series ${k + 1}`, paint, line: isLine };
    k++;
    return entry;
  }));
}

const themes = new WeakMap<Document, Theme>();

/** A theme part's colours and fonts, read once per parsed theme document (never changed after parsing). */
function themeOf(doc: Document | null): Theme {
  if (!doc) return readTheme(null);
  let theme = themes.get(doc);
  if (!theme) {
    theme = readTheme(doc);
    themes.set(doc, theme);
  }
  return theme;
}

export function chartSvg(xml: string, themeDoc: Document | null, w: number, h: number): string | null {
  const theme = themeOf(themeDoc);
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) return null;
  const m = readChart(doc, theme);
  if (!m) return null;
  const W = Math.max(w, 40);
  const H = Math.max(h, 30);
  const c = new Canvas(theme.minorFont);
  const bg = m.background === undefined ? { color: '#ffffff', alpha: 1 } : m.background;
  const border = m.border?.paint === undefined ? (m.border ? null : { color: GRID, alpha: 1 }) : m.border.paint;
  c.rect(0.5, 0.5, W - 1, H - 1, bg, border ? stroke(border, 1) : '');
  const px = m.textSize * PT;
  let box: Box = { x: 8, y: 8, w: W - 16, h: H - 16 };
  if (m.title) {
    const tpx = m.titleSize * PT;
    c.text(W / 2, box.y + tpx * 0.7, m.title, tpx);
    box = { ...box, y: box.y + tpx * 1.5, h: box.h - tpx * 1.5 };
  }
  if (m.legend) {
    const entries = legendEntries(m, theme);
    const lpx = m.legendSize * PT;
    const row = lpx * 1.5;
    const sym = lpx * 0.7;
    const width = (e: LegendEntry) => measure(e.label, lpx, c.font) + sym + lpx * 0.4;
    const draw = (e: LegendEntry, x: number, y: number) => {
      if (e.line) {
        c.line(x, y, x + sym * 1.4, y, e.paint?.color ?? INK, 2);
        c.text(x + sym * 1.4 + lpx * 0.3, y, e.label, lpx, 'start');
      } else {
        c.rect(x, y - sym / 2, sym, sym, e.paint);
        c.text(x + sym + lpx * 0.3, y, e.label, lpx, 'start');
      }
    };
    if (m.legend === 'r' || m.legend === 'l' || m.legend === 'tr') {
      const colW = Math.min(Math.max(0, ...entries.map((e) => width(e) + (e.line ? sym * 0.4 : 0))), W * 0.4);
      const x = m.legend === 'l' ? box.x : box.x + box.w - colW;
      let y = (m.legend === 'tr' ? box.y : box.y + box.h / 2 - (entries.length * row) / 2) + row / 2;
      for (const e of entries) {
        draw(e, x, y);
        y += row;
      }
      box = m.legend === 'l' ? { ...box, x: box.x + colW + 6, w: box.w - colW - 6 } : { ...box, w: box.w - colW - 6 };
    } else {
      const total = entries.reduce((a, e) => a + width(e) + lpx, 0);
      let x = box.x + Math.max((box.w - total) / 2, 0);
      const y = m.legend === 't' ? box.y + row / 2 : box.y + box.h - row / 2;
      for (const e of entries) {
        draw(e, x, y);
        x += width(e) + lpx;
      }
      box = m.legend === 't' ? { ...box, y: box.y + row, h: box.h - row } : { ...box, h: box.h - row };
    }
  }
  if (box.w > 8 && box.h > 8) {
    const first = m.plots[0];
    if (first.kind === ChartKind.Pie || first.kind === ChartKind.Doughnut) drawPie(c, first, box, theme, px);
    else if (first.kind === ChartKind.Radar) drawRadar(c, m, first, box, theme, px);
    else if (first.kind === ChartKind.Surface) drawSurface(c, m, first, box, theme, px);
    else drawAxes(c, m, theme, box, px);
  }
  const font = escapeXml(`'${theme.minorFont}', Calibri, Arial, sans-serif`);
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}" font-family="${font}">${c.parts.join('')}</svg>`;
}
