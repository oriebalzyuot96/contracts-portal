/**
 * Builds a DrawingML chart part (ECMA-376 Part 1, 21.2) from a small table of values, and reads a
 * chart part back into that table so it can be edited. The values live in the part's caches
 * (c:strCache, c:numCache); no workbook is embedded, so Word shows the chart and its values but
 * says the linked data is unavailable if asked to edit them in Excel.
 */
import { CHART_NS } from './chart-ns';
import { A_NS, parseXml, R_NS, W_NS, WP_NS } from './xml';
import { EMU, nextDrawingId } from './objects';
import { columnName } from './formula';

export enum ChartType {
  Column = 'column',
  Bar = 'bar',
  Line = 'line',
  Area = 'area',
  Pie = 'pie',
  Doughnut = 'doughnut',
  Scatter = 'scatter',
}

export interface ChartSeriesValues {
  name: string;
  values: (number | null)[];
}

export interface ChartTable {
  type: ChartType;
  title: string;
  categories: string[];
  series: ChartSeriesValues[];
  legend: boolean;
  labels: boolean;
  /** Bars of a series sit on top of each other instead of side by side. */
  stacked?: boolean;
}

const CAT_AX = 1001;
const VAL_AX = 1002;

const esc = (s: string) =>
  s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

function strCache(values: string[]): string {
  const pts = values.map((v, i) => `<c:pt idx="${i}"><c:v>${esc(v)}</c:v></c:pt>`).join('');
  return `<c:strCache><c:ptCount val="${values.length}"/>${pts}</c:strCache>`;
}

function numCache(values: (number | null)[]): string {
  const pts = values
    .map((v, i) => (v === null || !Number.isFinite(v) ? '' : `<c:pt idx="${i}"><c:v>${v}</c:v></c:pt>`))
    .join('');
  return `<c:numCache><c:formatCode>General</c:formatCode><c:ptCount val="${values.length}"/>${pts}</c:numCache>`;
}

function labelsXml(on: boolean, percent: boolean): string {
  const flag = (name: string, v: boolean) => `<c:${name} val="${v ? 1 : 0}"/>`;
  return (
    '<c:dLbls>' +
    flag('showLegendKey', false) +
    flag('showVal', on && !percent) +
    flag('showCatName', false) +
    flag('showSerName', false) +
    flag('showPercent', on && percent) +
    flag('showBubbleSize', false) +
    '</c:dLbls>'
  );
}

function seriesXml(t: ChartTable, s: ChartSeriesValues, i: number): string {
  const rows = t.categories.length;
  const col = columnName(i + 1);
  const name = `<c:tx><c:strRef><c:f>Sheet1!$${col}$1</c:f>${strCache([s.name])}</c:strRef></c:tx>`;
  const values = t.categories.map((_, r) => s.values[r] ?? null);
  const valRef = `<c:numRef><c:f>Sheet1!$${col}$2:$${col}$${rows + 1}</c:f>${numCache(values)}</c:numRef>`;
  const head = `<c:idx val="${i}"/><c:order val="${i}"/>${name}`;
  if (t.type === ChartType.Scatter) {
    const xs = t.categories.map(c => (c.trim() === '' || isNaN(Number(c)) ? null : Number(c)));
    const textual = xs.some((x, r) => x === null && t.categories[r].trim() !== '');
    const range = `<c:f>Sheet1!$A$2:$A$${rows + 1}</c:f>`;
    const xRef = textual ? `<c:strRef>${range}${strCache(t.categories)}</c:strRef>` : `<c:numRef>${range}${numCache(xs)}</c:numRef>`;
    return `<c:ser>${head}<c:marker><c:symbol val="circle"/><c:size val="6"/></c:marker><c:xVal>${xRef}</c:xVal><c:yVal>${valRef}</c:yVal><c:smooth val="0"/></c:ser>`;
  }
  const cat = `<c:cat><c:strRef><c:f>Sheet1!$A$2:$A$${rows + 1}</c:f>${strCache(t.categories)}</c:strRef></c:cat>`;
  const body = `${cat}<c:val>${valRef}</c:val>`;
  if (t.type === ChartType.Line) return `<c:ser>${head}<c:marker><c:symbol val="circle"/><c:size val="5"/></c:marker>${body}<c:smooth val="0"/></c:ser>`;
  if (t.type === ChartType.Column || t.type === ChartType.Bar)
    return `<c:ser>${head}<c:invertIfNegative val="0"/>${body}</c:ser>`;
  return `<c:ser>${head}${body}</c:ser>`;
}

function axesXml(t: ChartTable): string {
  const common = (pos: string) =>
    `<c:scaling><c:orientation val="minMax"/></c:scaling><c:delete val="0"/><c:axPos val="${pos}"/>`;
  const ticks = '<c:majorTickMark val="out"/><c:minorTickMark val="none"/><c:tickLblPos val="nextTo"/>';
  const fmt = '<c:numFmt formatCode="General" sourceLinked="1"/>';
  const grid = '<c:majorGridlines/>';
  const horizontal = t.type === ChartType.Bar;
  if (t.type === ChartType.Scatter)
    return (
      `<c:valAx><c:axId val="${CAT_AX}"/>${common('b')}${fmt}${ticks}<c:crossAx val="${VAL_AX}"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx>` +
      `<c:valAx><c:axId val="${VAL_AX}"/>${common('l')}${grid}${fmt}${ticks}<c:crossAx val="${CAT_AX}"/><c:crosses val="autoZero"/><c:crossBetween val="midCat"/></c:valAx>`
    );
  return (
    `<c:catAx><c:axId val="${CAT_AX}"/>${common(horizontal ? 'l' : 'b')}${fmt}${ticks}<c:crossAx val="${VAL_AX}"/><c:crosses val="autoZero"/><c:auto val="1"/><c:lblAlgn val="ctr"/><c:lblOffset val="100"/><c:noMultiLvlLbl val="0"/></c:catAx>` +
    `<c:valAx><c:axId val="${VAL_AX}"/>${common(horizontal ? 'b' : 'l')}${grid}${fmt}${ticks}<c:crossAx val="${CAT_AX}"/><c:crosses val="autoZero"/><c:crossBetween val="between"/></c:valAx>`
  );
}

function plotXml(t: ChartTable): string {
  const round = t.type === ChartType.Pie || t.type === ChartType.Doughnut;
  // A pie or doughnut draws one ring per series; Word shows only the first series of a pie.
  const series = (t.type === ChartType.Pie ? t.series.slice(0, 1) : t.series).map((s, i) => seriesXml(t, s, i)).join('');
  const labels = labelsXml(t.labels, round);
  const axIds = `<c:axId val="${CAT_AX}"/><c:axId val="${VAL_AX}"/>`;
  switch (t.type) {
    case ChartType.Column:
    case ChartType.Bar:
      return `<c:barChart><c:barDir val="${t.type === ChartType.Bar ? 'bar' : 'col'}"/><c:grouping val="${t.stacked ? 'stacked' : 'clustered'}"/><c:varyColors val="0"/>${series}${labels}<c:gapWidth val="150"/>${t.stacked ? '<c:overlap val="100"/>' : ''}${axIds}</c:barChart>`;
    case ChartType.Line:
      return `<c:lineChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}${labels}<c:marker val="1"/>${axIds}</c:lineChart>`;
    case ChartType.Area:
      return `<c:areaChart><c:grouping val="standard"/><c:varyColors val="0"/>${series}${labels}${axIds}</c:areaChart>`;
    case ChartType.Pie:
      return `<c:pieChart><c:varyColors val="1"/>${series}${labels}<c:firstSliceAng val="0"/></c:pieChart>`;
    case ChartType.Doughnut:
      return `<c:doughnutChart><c:varyColors val="1"/>${series}${labels}<c:firstSliceAng val="0"/><c:holeSize val="50"/></c:doughnutChart>`;
    case ChartType.Scatter:
      return `<c:scatterChart><c:scatterStyle val="lineMarker"/><c:varyColors val="0"/>${series}${labels}${axIds}</c:scatterChart>`;
  }
}

/** The chart part for a table of values. */
export function chartXml(t: ChartTable): string {
  const round = t.type === ChartType.Pie || t.type === ChartType.Doughnut;
  const title = t.title.trim()
    ? `<c:title><c:tx><c:rich><a:bodyPr/><a:lstStyle/><a:p><a:r><a:t>${esc(t.title.trim())}</a:t></a:r></a:p></c:rich></c:tx><c:overlay val="0"/></c:title><c:autoTitleDeleted val="0"/>`
    : '<c:autoTitleDeleted val="1"/>';
  const legend = t.legend ? `<c:legend><c:legendPos val="${round ? 'r' : 'b'}"/><c:overlay val="0"/></c:legend>` : '';
  return (
    '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
    `<c:chartSpace xmlns:c="${CHART_NS}" xmlns:a="${A_NS}" xmlns:r="${R_NS}">` +
    '<c:date1904 val="0"/><c:roundedCorners val="0"/>' +
    `<c:chart>${title}<c:plotArea><c:layout/>${plotXml(t)}${round ? '' : axesXml(t)}</c:plotArea>${legend}` +
    '<c:plotVisOnly val="1"/><c:dispBlanksAs val="gap"/></c:chart>' +
    '</c:chartSpace>'
  );
}

/** An in-line drawing run that shows the chart part `relId`, `w` by `h` pixels. */
export function chartRun(relId: string, name: string, w: number, h: number, descr = ''): Element {
  const id = nextDrawingId();
  const cx = Math.round(w * EMU);
  const cy = Math.round(h * EMU);
  const xml =
    `<w:r xmlns:w="${W_NS}" xmlns:wp="${WP_NS}" xmlns:a="${A_NS}" xmlns:c="${CHART_NS}" xmlns:r="${R_NS}"><w:drawing>` +
    `<wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="${cx}" cy="${cy}"/><wp:effectExtent l="0" t="0" r="0" b="0"/>` +
    `<wp:docPr id="${id}" name="${esc(name)}"${descr ? ` descr="${esc(descr)}"` : ''}/><wp:cNvGraphicFramePr/>` +
    `<a:graphic><a:graphicData uri="${CHART_NS}"><c:chart r:id="${esc(relId)}"/></a:graphicData></a:graphic>` +
    '</wp:inline></w:drawing></w:r>';
  return parseXml(xml).documentElement;
}

/** A copy of a chart run that shows another chart part. */
export function withChartRel(run: Element, relId: string): Element {
  const copy = run.cloneNode(true) as Element;
  copy.getElementsByTagNameNS(CHART_NS, 'chart')[0]?.setAttributeNS(R_NS, 'r:id', relId);
  return copy;
}

const PLOTS: Record<string, ChartType> = {
  lineChart: ChartType.Line,
  line3DChart: ChartType.Line,
  areaChart: ChartType.Area,
  area3DChart: ChartType.Area,
  pieChart: ChartType.Pie,
  pie3DChart: ChartType.Pie,
  ofPieChart: ChartType.Pie,
  doughnutChart: ChartType.Doughnut,
  scatterChart: ChartType.Scatter,
};

const c = (el: Element | null | undefined, name: string): Element | null =>
  el ? (Array.from(el.children).find(k => k.namespaceURI === CHART_NS && k.localName === name) ?? null) : null;
const cAll = (el: Element | null | undefined, name: string): Element[] =>
  el ? Array.from(el.children).filter(k => k.namespaceURI === CHART_NS && k.localName === name) : [];
const val = (el: Element | null) => el?.getAttribute('val') ?? null;

/** The cached points of a c:strRef / c:numRef / c:strLit / c:numLit holder, by index. */
function cached(holder: Element | null): string[] {
  const multi = c(c(holder, 'multiLvlStrRef'), 'multiLvlStrCache');
  const list =
    c(c(holder, 'strRef'), 'strCache') ??
    c(c(holder, 'numRef'), 'numCache') ??
    c(holder, 'strLit') ??
    c(holder, 'numLit') ??
    c(multi, 'lvl');
  if (!list) return [];
  const count = Number(val(c(list, 'ptCount')) ?? val(c(multi, 'ptCount')) ?? 0);
  const out: string[] = new Array(Math.max(0, count)).fill('');
  for (const pt of cAll(list, 'pt')) {
    const i = Number(pt.getAttribute('idx'));
    if (Number.isInteger(i) && i >= 0) out[i] = c(pt, 'v')?.textContent ?? '';
  }
  return out;
}

function seriesName(ser: Element, i: number): string {
  const tx = c(ser, 'tx');
  return cached(tx)[0] ?? c(tx, 'v')?.textContent ?? `Series ${i + 1}`;
}

/** The table behind a chart part, or null when its kind cannot be edited here (radar, stock, surface, bubble). */
export function chartTableOf(xml: string): ChartTable | null {
  const doc = new DOMParser().parseFromString(xml, 'application/xml');
  if (doc.getElementsByTagName('parsererror').length) return null;
  const chart = doc.getElementsByTagNameNS(CHART_NS, 'chart')[0];
  const plotArea = c(chart, 'plotArea');
  const plot = Array.from(plotArea?.children ?? []).find(k => k.namespaceURI === CHART_NS && /Chart$/.test(k.localName));
  if (!plot) return null;
  let type = PLOTS[plot.localName];
  if (plot.localName === 'barChart' || plot.localName === 'bar3DChart')
    type = val(c(plot, 'barDir')) === 'bar' ? ChartType.Bar : ChartType.Column;
  if (!type) return null;
  const sers = cAll(plot, 'ser');
  const scatter = type === ChartType.Scatter;
  const categories = sers.length ? cached(c(sers[0], scatter ? 'xVal' : 'cat')) : [];
  const series = sers.map((ser, i) => {
    const raw = cached(c(ser, scatter ? 'yVal' : 'val'));
    return {
      name: seriesName(ser, i),
      values: raw.map(v => (v.trim() === '' || isNaN(Number(v)) ? null : Number(v))),
    };
  });
  const rows = Math.max(categories.length, ...series.map(s => s.values.length), 0);
  const titleText = Array.from(c(chart, 'title')?.getElementsByTagNameNS(A_NS, 't') ?? [])
    .map(t => t.textContent ?? '')
    .join('');
  const labels = c(plot, 'dLbls') ?? (sers[0] ? c(sers[0], 'dLbls') : null);
  return {
    type,
    title: titleText,
    categories: Array.from({ length: rows }, (_, r) => categories[r] ?? ''),
    series: series.map(s => ({ name: s.name, values: Array.from({ length: rows }, (_, r) => s.values[r] ?? null) })),
    legend: !!c(chart, 'legend'),
    labels: val(c(labels, 'showVal')) === '1' || val(c(labels, 'showPercent')) === '1',
  };
}

/** A starting table for a new chart: three categories and two series. */
export function sampleTable(type: ChartType, names: { category: string; series: string }): ChartTable {
  return {
    type,
    title: '',
    categories: [1, 2, 3].map(n => (type === ChartType.Scatter ? String(n) : `${names.category} ${n}`)),
    series: [
      { name: `${names.series} 1`, values: [4.3, 2.5, 3.5] },
      { name: `${names.series} 2`, values: [2.4, 4.4, 1.8] },
    ],
    legend: true,
    labels: false,
  };
}
