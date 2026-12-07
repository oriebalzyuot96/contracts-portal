import { layoutLegend, legendHeight, legendNames } from './chart-legend';
import type { ChartBox, ChartData, ChartMark } from '../../types/charts-chart.types';
import { ChartAnchor } from '../../enums/charts-chart-anchor.enum';
import { ChartKind } from '../../enums/charts-chart-kind.enum';
import { ChartMarkType } from '../../enums/charts-chart-mark-type.enum';
import { CHART_LABEL_SIZE } from '../../constants/charts-3.constants';

const PAD = 28;
const TICK_COUNT = 4;
const TICK_CHAR_WIDTH = CHART_LABEL_SIZE * 0.6;
const TICK_GAP = 4;

/** A round axis maximum: 1, 2, 5 or 10 times a power of ten that holds the largest value. */
export function niceMax(value: number): number {
  if (!(value > 0)) return 1;
  const power = Math.pow(10, Math.floor(Math.log10(value)));
  const unit = value / power;
  const step = unit <= 1 ? 1 : unit <= 2 ? 2 : unit <= 5 ? 5 : 10;
  return step * power;
}

/**
 * The marks of a chart in a box. In right-to-left the categories run from the right and the value
 * axis sits on the right, so an Arabic chart reads like an Arabic page. Bars and lines draw negative
 * values below a zero line; stacked bars, pies and donuts count them as zero, and a missing value
 * is zero. A pie names its slices, and a chart of several series names them, in a
 * legend along the bottom.
 */
export function layoutChart(data: ChartData, size: ChartBox, rtl: boolean): ChartMark[] {
  const raw = data.series.map(s => data.categories.map((_, i) => Number(s.values[i]) || 0));
  const clean = raw.map(values => values.map(value => Math.max(0, value)));
  const names = legendNames(data);
  const room = legendHeight(names, size.width);
  const plot = { width: size.width, height: size.height - room };
  const marks =
    data.kind === ChartKind.Pie || data.kind === ChartKind.Donut
      ? radial(data, clean, plot)
      : cartesian(data, data.stacked === true ? clean : raw, plot, rtl);
  return room && marks.length ? [...marks, ...layoutLegend(names, size, rtl)] : marks;
}

function cartesian(data: ChartData, clean: number[][], size: ChartBox, rtl: boolean): ChartMark[] {
  const marks: ChartMark[] = [];
  const top = PAD / 2;
  const height = size.height - PAD * 1.5;
  const stacked = data.stacked === true && data.kind === ChartKind.Bar;
  const columnTotals = data.categories.map((_, i) => clean.reduce((sum, values) => sum + values[i], 0));
  const scaled = stacked ? columnTotals : clean.flat();
  const highest = Math.max(0, ...scaled);
  const lowest = Math.min(0, ...scaled);
  const min = lowest < 0 ? -niceMax(-lowest) : 0;
  const max = highest > 0 || lowest === 0 ? niceMax(highest) : 0;
  const range = max - min;
  const ticks = Array.from({ length: TICK_COUNT + 1 }, (_, tick) => min + (range / TICK_COUNT) * tick);
  const tickText = ticks.map(value => String(Math.round(value * 100) / 100));
  const axisRoom = Math.max(
    PAD,
    Math.max(...tickText.map(text => text.length)) * TICK_CHAR_WIDTH + TICK_GAP * 2
  );
  const left = rtl ? PAD : axisRoom;
  const width = size.width - PAD - axisRoom;
  const count = Math.max(1, data.categories.length);
  const band = width / count;
  const x0 = (index: number): number => left + (rtl ? count - 1 - index : index) * band;
  const yOf = (value: number): number => top + height - ((value - min) / range) * height;
  const axisX = rtl ? left + width : left;
  ticks.forEach((value, tick) => {
    marks.push({
      type: ChartMarkType.Line,
      x1: left,
      y1: yOf(value),
      x2: left + width,
      y2: yOf(value),
      axis: tick === 0 && min === 0,
    });
    marks.push({
      type: ChartMarkType.Label,
      text: tickText[tick],
      x: rtl ? axisX + TICK_GAP : axisX - TICK_GAP,
      y: yOf(value),
      anchor: rtl ? ChartAnchor.Start : ChartAnchor.End,
    });
  });
  if (min < 0) {
    marks.push({ type: ChartMarkType.Line, x1: left, y1: yOf(0), x2: left + width, y2: yOf(0), axis: true });
  }
  data.categories.forEach((name, i) =>
    marks.push({ type: ChartMarkType.Label, text: name, x: x0(i) + band / 2, y: top + height + 14, anchor: ChartAnchor.Middle })
  );
  const seriesCount = Math.max(1, clean.length);
  clean.forEach((values, s) => {
    if (stacked) {
      values.forEach((value, i) => {
        const below = clean.slice(0, s).reduce((sum, earlier) => sum + earlier[i], 0);
        const barHeight = (value / range) * height;
        marks.push({
          type: ChartMarkType.Rect,
          x: x0(i) + band * 0.15,
          y: yOf(below + value),
          width: band * 0.7,
          height: barHeight,
          series: s,
        });
      });
    } else if (data.kind === ChartKind.Bar) {
      const slot = (band * 0.7) / seriesCount;
      values.forEach((value, i) => {
        marks.push({
          type: ChartMarkType.Rect,
          x: x0(i) + band * 0.15 + (rtl ? seriesCount - 1 - s : s) * slot,
          y: Math.min(yOf(0), yOf(value)),
          width: slot,
          height: Math.abs(yOf(0) - yOf(value)),
          series: s,
        });
      });
    } else {
      marks.push({
        type: ChartMarkType.Polyline,
        points: values.map((value, i) => [x0(i) + band / 2, yOf(value)] as const),
        series: s,
      });
    }
  });
  return marks;
}

function radial(data: ChartData, clean: number[][], size: ChartBox): ChartMark[] {
  const values = clean[0] ?? [];
  const total = values.reduce((sum, v) => sum + v, 0);
  if (!total) return [];
  const r = Math.max(1, Math.min(size.width, size.height) / 2 - PAD / 2);
  const marks: ChartMark[] = [];
  let angle = -Math.PI / 2;
  values.forEach((value, i) => {
    if (!value) return;
    const to = angle + (value / total) * Math.PI * 2;
    marks.push({
      type: ChartMarkType.Wedge,
      cx: size.width / 2,
      cy: size.height / 2,
      r,
      inner: data.kind === ChartKind.Donut ? r * 0.55 : 0,
      from: angle,
      to,
      series: i,
    });
    angle = to;
  });
  return marks;
}
