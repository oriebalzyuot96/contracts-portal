/** Shared drawing tools for the chart renderers: text measure, number formats, scales and an SVG canvas. */
import { accentColor, Axis, Labels, Series } from './chart-model';
import { escapeXml, fillAttr, Paint, Theme } from './drawing-color';

export const PT = 96 / 72;
export const INK = '#595959';
export const GRID = '#d9d9d9';

let measurer: OffscreenCanvasRenderingContext2D | null | undefined;
let measurerFont = '';
export function measure(text: string, px: number, font: string): number {
  if (measurer === undefined)
    measurer =
      typeof OffscreenCanvas === 'undefined' ? null : new OffscreenCanvas(1, 1).getContext('2d');
  if (!measurer) return text.length * px * 0.55;
  const css = `${px}px "${font}", Arial, sans-serif`;
  if (css !== measurerFont) {
    measurer.font = css;
    measurerFont = css;
  }
  return measurer.measureText(text).width;
}

/** A small subset of spreadsheet number formats: decimals, thousands separators, percent, literals. */
export function formatNumber(v: number, code: string | null): string {
  const sections = (code ?? 'General').split(';');
  let section = (v < 0 && sections[1] ? sections[1] : sections[0]).replace(/\[[^\]]*\]/g, '');
  if (!section || /^general$/i.test(section.trim())) return String(+v.toPrecision(10));
  const abs = v < 0 && sections[1] ? -v : v;
  const percent = section.includes('%');
  const scaled = percent ? abs * 100 : abs;
  const pattern = section.match(/[#0,]*\.?[#0]*/g)?.find(m => /[#0]/.test(m)) ?? '0';
  const decimals = pattern.split('.')[1]?.length ?? 0;
  let s = Math.abs(scaled).toFixed(decimals);
  if (/[#0],[#0]/.test(pattern)) s = s.replace(/^(\d+)/, d => d.replace(/\B(?=(\d{3})+$)/g, ','));
  if (scaled < 0) s = '-' + s;
  section = section
    .replace(pattern, '\u0000')
    .replace(/"([^"]*)"/g, '$1')
    .replace(/\\(.)/g, '$1')
    .replace(/_.|\*./g, '');
  return section.replace('\u0000', s);
}

export interface Scale {
  lo: number;
  hi: number;
  step: number;
}

export function niceScale(min: number, max: number, ax: Axis | undefined, ticks: number): Scale {
  if (!Number.isFinite(min) || !Number.isFinite(max)) [min, max] = [0, 1];
  if (ax?.min !== null && ax?.min !== undefined) min = ax.min;
  if (ax?.max !== null && ax?.max !== undefined) max = ax.max;
  if (min === max) max = min + 1;
  const rough = (max - min) / Math.max(ticks, 2);
  const mag = 10 ** Math.floor(Math.log10(rough));
  const major = ax?.major && ax.major > 0 ? ax.major : null;
  const step = major ?? [1, 2, 2.5, 5, 10].map(m => m * mag).find(s => s >= rough) ?? 10 * mag;
  return {
    lo: ax?.min ?? Math.floor(min / step + 1e-9) * step,
    hi: ax?.max ?? Math.ceil(max / step - 1e-9) * step,
    step,
  };
}

export const ticksOf = (s: Scale) => {
  const out: number[] = [];
  for (let v = s.lo, i = 0; v <= s.hi + s.step * 1e-6 && i < 200; v = s.lo + ++i * s.step)
    out.push(+v.toPrecision(12));
  return out;
};

export class Canvas {
  readonly parts: string[] = [];
  constructor(readonly font: string) {}

  rect(x: number, y: number, w: number, h: number, fill: Paint | null | undefined, stroke = '') {
    if (w < 0) [x, w] = [x + w, -w];
    if (h < 0) [y, h] = [y + h, -h];
    this.parts.push(
      `<rect x="${x.toFixed(2)}" y="${y.toFixed(2)}" width="${w.toFixed(2)}" height="${h.toFixed(2)}" ${fillAttr(fill)} ${stroke}/>`
    );
  }

  line(x1: number, y1: number, x2: number, y2: number, color: string, width = 1) {
    this.parts.push(
      `<line x1="${x1.toFixed(2)}" y1="${y1.toFixed(2)}" x2="${x2.toFixed(2)}" y2="${y2.toFixed(2)}" stroke="${color}" stroke-width="${width}"/>`
    );
  }

  path(d: string, attrs: string) {
    this.parts.push(`<path d="${d}" ${attrs}/>`);
  }

  text(x: number, y: number, s: string, px: number, anchor = 'middle', color = INK, extra = '') {
    if (!s) return;
    this.parts.push(
      `<text x="${x.toFixed(2)}" y="${y.toFixed(2)}" font-size="${px.toFixed(2)}" fill="${color}" text-anchor="${anchor}" dominant-baseline="central" ${extra}>${escapeXml(s)}</text>`
    );
  }
}

export const stroke = (p: Paint | null | undefined, w: number) =>
  p
    ? `stroke="${p.color}" stroke-width="${w.toFixed(2)}"${p.alpha < 1 ? ` stroke-opacity="${p.alpha}"` : ''}`
    : '';
export const seriesColor = (s: Series, k: number, theme: Theme) => s.fill ?? accentColor(k, theme);
export const lineColor = (s: Series, k: number, theme: Theme) =>
  s.line?.paint === undefined ? accentColor(k, theme) : s.line.paint;
export const lineWidth = (s: Series, fallback: number) => (s.line ? s.line.width / 9525 : fallback);

export function labelText(l: Labels, s: Series, i: number, v: number, pct: number | null): string {
  const parts: string[] = [];
  if (l.ser) parts.push(s.name);
  if (l.cat) parts.push(s.cats[i] ?? String(i + 1));
  if (l.val) parts.push(formatNumber(v, l.format ?? s.format));
  if (l.pct && pct !== null) parts.push(formatNumber(pct, '0%'));
  return parts.join(', ');
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export function marker(c: Canvas, x: number, y: number, symbol: string, fill: Paint, size: number) {
  const r = size / 2;
  const f = fillAttr(fill);
  if (symbol === 'square') c.rect(x - r, y - r, size, size, fill);
  else if (symbol === 'diamond')
    c.path(`M${x} ${y - r}L${x + r} ${y}L${x} ${y + r}L${x - r} ${y}Z`, f);
  else if (symbol === 'triangle') c.path(`M${x} ${y - r}L${x + r} ${y + r}L${x - r} ${y + r}Z`, f);
  else if (symbol === 'dash') c.rect(x - r, y - size / 8, size, size / 4, fill);
  else if (symbol === 'dot')
    c.parts.push(
      `<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${(r / 2).toFixed(2)}" ${f}/>`
    );
  else if (symbol === 'x' || symbol === 'plus' || symbol === 'star')
    c.path(
      `M${x - r} ${y - r}L${x + r} ${y + r}M${x + r} ${y - r}L${x - r} ${y + r}`,
      `fill="none" stroke="${fill.color}" stroke-width="1.5"`
    );
  else c.parts.push(`<circle cx="${x.toFixed(2)}" cy="${y.toFixed(2)}" r="${r.toFixed(2)}" ${f}/>`);
}
