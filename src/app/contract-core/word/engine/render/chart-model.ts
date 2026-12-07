/** Reads a DrawingML chart part (ECMA-376 Part 1, 21.2) into a small model using its cached values. */
import { kid, kids, lineOf, fillOf, Paint, Stroke, Theme, resolveColor } from './drawing-color';

export enum ChartKind {
  Bar = 'bar',
  Line = 'line',
  Area = 'area',
  Pie = 'pie',
  Doughnut = 'doughnut',
  Scatter = 'scatter',
  Radar = 'radar',
  Stock = 'stock',
  Bubble = 'bubble',
  Surface = 'surface',
}

export interface Labels {
  val: boolean;
  cat: boolean;
  ser: boolean;
  pct: boolean;
  pos: string | null;
  format: string | null;
}

export interface Series {
  name: string;
  cats: string[];
  vals: (number | null)[];
  xs: (number | null)[] | null;
  format: string;
  fill: Paint | null | undefined;
  line: Stroke | undefined;
  marker: string | null;
  markerFill: Paint | null | undefined;
  points: Map<number, Paint | null>;
  labels: Labels | null;
  /** Bubble sizes (c:bubbleSize). */
  sizes: (number | null)[];
}

/** Up and down bars of a stock chart (21.2.2.218). */
export interface UpDown {
  gap: number;
  up: Paint | null | undefined;
  down: Paint | null | undefined;
  upLine: Stroke | undefined;
  downLine: Stroke | undefined;
}

export interface Plot {
  kind: ChartKind;
  horizontal: boolean;
  grouping: string;
  gap: number;
  overlap: number;
  vary: boolean;
  series: Series[];
  hole: number;
  firstAngle: number;
  markers: boolean;
  axIds: string[];
  labels: Labels | null;
  /** standard, marker or filled (c:radarStyle). */
  radarStyle: string;
  /** Percent of the default bubble size (c:bubbleScale) and what the size measures (area or w). */
  bubbleScale: number;
  sizeRepresents: string;
  showNegBubbles: boolean;
  /** Stock high-low lines: their stroke, or null when absent. */
  hiLow: Stroke | null;
  upDown: UpDown | null;
  wireframe: boolean;
  /** Surface band formats by band index (c:bandFmts). */
  bands: Map<number, Paint | null>;
}

export interface Axis {
  id: string;
  /** catAx, valAx, dateAx or serAx. */
  type: string;
  isCategory: boolean;
  pos: string;
  deleted: boolean;
  min: number | null;
  max: number | null;
  major: number | null;
  reversed: boolean;
  grid: boolean;
  labels: boolean;
  format: string | null;
  title: string | null;
  between: boolean;
  line: Stroke | undefined;
}

export interface ChartModel {
  title: string | null;
  titleSize: number;
  textSize: number;
  legend: string | null;
  legendSize: number;
  plots: Plot[];
  axes: Map<string, Axis>;
  background: Paint | null | undefined;
  border: Stroke | undefined;
  plotFill: Paint | null | undefined;
}

const KINDS: Record<string, ChartKind> = {
  barChart: ChartKind.Bar, bar3DChart: ChartKind.Bar, lineChart: ChartKind.Line, line3DChart: ChartKind.Line,
  areaChart: ChartKind.Area, area3DChart: ChartKind.Area, pieChart: ChartKind.Pie, pie3DChart: ChartKind.Pie,
  ofPieChart: ChartKind.Pie, doughnutChart: ChartKind.Doughnut, scatterChart: ChartKind.Scatter,
  radarChart: ChartKind.Radar, stockChart: ChartKind.Stock, bubbleChart: ChartKind.Bubble, surfaceChart: ChartKind.Surface,
  surface3DChart: ChartKind.Surface,
};

const val = (el: Element | null, name: string) => kid(el, name)?.getAttribute('val') ?? null;
const on = (el: Element | null, name: string, fallback = false) => {
  const v = val(el, name);
  if (v === null) return kid(el, name) ? true : fallback;
  return v === '1' || v === 'true';
};
const num = (el: Element | null, name: string): number | null => {
  const v = val(el, name);
  return v === null || v === '' || !Number.isFinite(+v) ? null : +v;
};

/** Text of a rich title (c:tx/c:rich) or a string reference. */
function richText(tx: Element | null): string {
  if (!tx) return '';
  const rich = kid(tx, 'rich');
  if (rich) return kids(rich).filter((p) => p.localName === 'p').map((p) => Array.from(p.getElementsByTagNameNS('*', 't')).map((t) => t.textContent ?? '').join('')).join(' ');
  return strings(tx)[0] ?? kid(tx, 'v')?.textContent ?? '';
}

/** Most points read from one series cache. */
const MAX_POINTS = 10_000;

/** Point values of a strRef/numRef/strLit/numLit or multi-level cache. */
function cache(el: Element | null): { values: (string | null)[]; format: string | null } {
  if (!el) return { values: [], format: null };
  let c = kid(el, 'strRef') ?? kid(el, 'numRef') ?? kid(el, 'multiLvlStrRef');
  let data = c ? kid(c, 'strCache') ?? kid(c, 'numCache') ?? kid(c, 'multiLvlStrCache') : kid(el, 'strLit') ?? kid(el, 'numLit');
  if (data?.localName === 'multiLvlStrCache') data = kid(data, 'lvl');
  c = data;
  // A crafted ptCount or idx must not allocate a huge array.
  const count = Math.min(Math.max(Math.floor(num(c, 'ptCount') ?? 0), 0), MAX_POINTS);
  const values: (string | null)[] = Array.from({ length: count }, () => null);
  for (const pt of kids(c).filter((x) => x.localName === 'pt')) {
    const i = Math.floor(+(pt.getAttribute('idx') ?? values.length));
    if (i >= 0 && i < MAX_POINTS) values[i] = kid(pt, 'v')?.textContent ?? null;
  }
  for (let i = 0; i < values.length; i++) values[i] ??= null;
  return { values, format: kid(c, 'formatCode')?.textContent ?? null };
}

const strings = (el: Element | null) => cache(el).values.map((v) => v ?? '');
const numbers = (el: Element | null) => cache(el).values.map((v) => (v === null || v === '' || !Number.isFinite(+v) ? null : +v));

function readLabels(el: Element | null): Labels | null {
  if (!el || on(el, 'delete')) return null;
  const l: Labels = {
    val: on(el, 'showVal'), cat: on(el, 'showCatName'), ser: on(el, 'showSerName'), pct: on(el, 'showPercent'),
    pos: val(el, 'dLblPos'), format: kid(el, 'numFmt')?.getAttribute('formatCode') ?? null,
  };
  return l.val || l.cat || l.ser || l.pct ? l : null;
}

function readSeries(s: Element, theme: Theme, plotLabels: Labels | null): Series {
  const spPr = kid(s, 'spPr');
  const values = cache(kid(s, 'val') ?? kid(s, 'yVal'));
  const points = new Map<number, Paint | null>();
  for (const d of kids(s).filter((x) => x.localName === 'dPt')) {
    const f = fillOf(kid(d, 'spPr'), theme);
    if (f !== undefined) points.set(num(d, 'idx') ?? 0, f);
  }
  const marker = kid(s, 'marker');
  const xEl = kid(s, 'xVal');
  return {
    name: richText(kid(s, 'tx')),
    cats: strings(kid(s, 'cat') ?? xEl),
    vals: numbers(kid(s, 'val') ?? kid(s, 'yVal')),
    xs: xEl ? numbers(xEl) : null,
    format: values.format ?? 'General',
    fill: fillOf(spPr, theme),
    line: lineOf(spPr, theme),
    marker: val(marker, 'symbol'),
    markerFill: fillOf(kid(marker, 'spPr'), theme),
    points,
    labels: kid(s, 'dLbls') ? readLabels(kid(s, 'dLbls')) : plotLabels,
    sizes: numbers(kid(s, 'bubbleSize')),
  };
}

function readAxis(a: Element, theme: Theme): Axis {
  const scaling = kid(a, 'scaling');
  const spPr = kid(a, 'spPr');
  const title = kid(a, 'title');
  return {
    id: val(a, 'axId') ?? '',
    type: a.localName,
    isCategory: a.localName === 'catAx' || a.localName === 'dateAx',
    pos: val(a, 'axPos') ?? 'b',
    deleted: on(a, 'delete'),
    min: num(scaling, 'min'),
    max: num(scaling, 'max'),
    major: num(a, 'majorUnit'),
    reversed: val(scaling, 'orientation') === 'maxMin',
    grid: !!kid(a, 'majorGridlines'),
    labels: val(a, 'tickLblPos') !== 'none',
    format: kid(a, 'numFmt')?.getAttribute('sourceLinked') === '1' ? null : kid(a, 'numFmt')?.getAttribute('formatCode') ?? null,
    title: title ? richText(kid(title, 'tx')) || null : null,
    between: val(a, 'crossBetween') !== 'midCat',
    line: lineOf(spPr, theme),
  };
}

function readUpDown(el: Element | null, theme: Theme): UpDown | null {
  if (!el) return null;
  const up = kid(kid(el, 'upBars'), 'spPr');
  const down = kid(kid(el, 'downBars'), 'spPr');
  return { gap: num(el, 'gapWidth') ?? 150, up: fillOf(up, theme), down: fillOf(down, theme), upLine: lineOf(up, theme), downLine: lineOf(down, theme) };
}

function readBands(el: Element | null, theme: Theme): Map<number, Paint | null> {
  const out = new Map<number, Paint | null>();
  for (const b of kids(el).filter((x) => x.localName === 'bandFmt')) {
    const f = fillOf(kid(b, 'spPr'), theme);
    if (f !== undefined) out.set(num(b, 'idx') ?? 0, f);
  }
  return out;
}

/** Size in points of the first run properties under a text-properties element (c:txPr or c:tx/c:rich). */
function textSize(el: Element | null, fallback: number): number {
  const r = el?.getElementsByTagNameNS('*', 'defRPr')[0] ?? el?.getElementsByTagNameNS('*', 'rPr')[0];
  const sz = r?.getAttribute('sz');
  return sz ? +sz / 100 : fallback;
}

export function readChart(doc: Document, theme: Theme): ChartModel | null {
  const space = doc.documentElement;
  const chart = kid(space, 'chart');
  const area = kid(chart, 'plotArea');
  if (!chart || !area) return null;
  const plots: Plot[] = [];
  for (const el of kids(area)) {
    const kind = KINDS[el.localName];
    if (!kind) continue;
    const labels = readLabels(kid(el, 'dLbls'));
    const grouping = val(el, 'grouping') ?? (kind === ChartKind.Bar ? 'clustered' : 'standard');
    plots.push({
      kind,
      horizontal: val(el, 'barDir') === 'bar',
      grouping,
      gap: num(el, 'gapWidth') ?? 150,
      overlap: num(el, 'overlap') ?? (grouping === 'stacked' || grouping === 'percentStacked' ? 100 : 0),
      vary: on(el, 'varyColors', kind === ChartKind.Pie || kind === ChartKind.Doughnut),
      series: kids(el).filter((s) => s.localName === 'ser').map((s) => readSeries(s, theme, labels)),
      hole: num(el, 'holeSize') ?? 50,
      firstAngle: num(el, 'firstSliceAng') ?? 0,
      markers: kind === ChartKind.Radar ? val(el, 'radarStyle') === 'marker' : kind === ChartKind.Scatter ? val(el, 'scatterStyle') !== 'line' && val(el, 'scatterStyle') !== 'smooth' : on(el, 'marker'),
      axIds: kids(el).filter((x) => x.localName === 'axId').map((x) => x.getAttribute('val') ?? ''),
      labels,
      radarStyle: val(el, 'radarStyle') ?? 'standard',
      bubbleScale: num(el, 'bubbleScale') ?? 100,
      sizeRepresents: val(el, 'sizeRepresents') ?? 'area',
      showNegBubbles: on(el, 'showNegBubbles'),
      hiLow: kid(el, 'hiLowLines') ? lineOf(kid(kid(el, 'hiLowLines'), 'spPr'), theme) ?? { paint: undefined, width: 9525, dash: null } : null,
      upDown: readUpDown(kid(el, 'upDownBars'), theme),
      wireframe: on(el, 'wireframe'),
      bands: readBands(kid(el, 'bandFmts'), theme),
    });
  }
  // Chart types without a renderer keep the placeholder.
  if (!plots.length || kids(area).some((e) => /Chart$/.test(e.localName) && !KINDS[e.localName])) return null;
  const axes = new Map<string, Axis>();
  for (const el of kids(area)) {
    if (['catAx', 'valAx', 'dateAx', 'serAx'].includes(el.localName)) {
      const ax = readAxis(el, theme);
      axes.set(ax.id, ax);
    }
  }
  const titleEl = kid(chart, 'title');
  let title: string | null = null;
  if (titleEl) {
    title = richText(kid(titleEl, 'tx'));
    const all = plots.flatMap((p) => p.series);
    if (!title && all.length === 1) title = all[0].name;
  } else if (!on(chart, 'autoTitleDeleted') && plots.length === 1 && plots[0].series.length === 1 && [ChartKind.Pie, ChartKind.Doughnut].includes(plots[0].kind)) {
    title = plots[0].series[0].name || null;
  }
  const spPr = kid(space, 'spPr');
  const legend = kid(chart, 'legend');
  const base = textSize(kid(space, 'txPr'), 10);
  return {
    title: title || null,
    titleSize: textSize(titleEl, 14),
    textSize: base,
    legend: legend ? val(legend, 'legendPos') ?? 'r' : null,
    legendSize: textSize(kid(legend, 'txPr'), base),
    plots,
    axes,
    background: fillOf(spPr, theme),
    border: lineOf(spPr, theme),
    plotFill: fillOf(kid(area, 'spPr'), theme),
  };
}

/** Default series colours: the six accents, then darker and lighter rounds of them. */
export function accentColor(i: number, theme: Theme): Paint {
  const el = document.createElementNS('http://schemas.openxmlformats.org/drawingml/2006/main', 'a:schemeClr');
  el.setAttribute('val', `accent${(i % 6) + 1}`);
  const round = Math.floor(i / 6) % 3;
  if (round) {
    const t = document.createElementNS('http://schemas.openxmlformats.org/drawingml/2006/main', round === 1 ? 'a:shade' : 'a:tint');
    t.setAttribute('val', '60000');
    el.appendChild(t);
  }
  return resolveColor(el, theme) ?? { color: '#4472c4', alpha: 1 };
}
