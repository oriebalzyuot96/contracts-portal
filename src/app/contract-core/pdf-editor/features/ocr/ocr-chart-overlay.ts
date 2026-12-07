import { OcrChartType } from '../../../ocr/enums/ocr-chart-type.enum';
import type { OcrChart } from '../../../ocr/models/ocr-chart.model';
import { colourHex } from '../../../ocr/utils/ocr-colour.util';
import { chartOverlay } from '../charts/chart-overlay';
import { ChartMarkType } from '../../enums/charts-chart-mark-type.enum';
import type { ChartMark } from '../../types/charts-chart.types';
import { ChartKind } from '../../enums/charts-chart-kind.enum';
import type { ChartData } from '../../types/charts-chart.types';
import type { PageOverlay } from '@contract-core/pdf-editor/models/page-ops-page-overlay.model';
import { CHART_PAPER_COLOUR, CHART_MARGIN_POINTS, DONUT_INNER_SHARE } from '../../constants/ocr-chart-overlay.constants';
import type { OcrPageSize } from '../../models/ocr-page-size.model';

const KINDS: Record<OcrChartType, ChartKind> = {
  [OcrChartType.Column]: ChartKind.Bar,
  [OcrChartType.StackedColumn]: ChartKind.Bar,
  [OcrChartType.Bar]: ChartKind.Bar,
  [OcrChartType.StackedBar]: ChartKind.Bar,
  [OcrChartType.Line]: ChartKind.Line,
  [OcrChartType.Pie]: ChartKind.Pie,
  [OcrChartType.Donut]: ChartKind.Donut,
  [OcrChartType.Area]: ChartKind.Line,
  [OcrChartType.Scatter]: ChartKind.Line,
  [OcrChartType.Unknown]: ChartKind.Bar,
};

/** The chart values the PDF chart tool draws from: categories as read (or numbered), series numbered. */
export function ocrChartData(chart: OcrChart): ChartData {
  return {
    kind: KINDS[chart.type],
    categories: chart.categories.map((name, index) => name || String(index + 1)),
    series: chart.series.map((series, index) => ({ name: series.name || String(index + 1), values: series.values.slice() })),
    ...(chart.type === OcrChartType.StackedColumn || chart.type === OcrChartType.StackedBar ? { stacked: true } : {}),
  };
}

/** The marks of a chart drawn again as it is on the picture, in points from the chart's top-left corner, each in its measured colour. */
interface DrawnChart {
  readonly marks: ChartMark[];
  readonly palette: string[];
  /** A pie is covered first (its numbers and edges would show through); bars are drawn exactly over themselves. */
  readonly cover: boolean;
}

/**
 * The bars or slices of a recognised chart as the picture shows them: the same places, sizes and
 * colours, and nothing the picture does not have (no value axis, gridlines, legend or category
 * names: the words of the chart stay the text that was read). Null for a chart whose marks were not
 * measured (a line chart), which is drawn by the chart tool as before.
 */
export function drawnChart(chart: OcrChart, scale: number): DrawnChart | null {
  if (chart.bars?.length) {
    return {
      marks: chart.bars.map((bar, series) => ({
        type: ChartMarkType.Rect as const,
        x: (bar.box.x - chart.box.x) * scale,
        y: (bar.box.y - chart.box.y) * scale,
        width: bar.box.width * scale,
        height: bar.box.height * scale,
        series,
      })),
      palette: chart.bars.map(bar => colourHex(bar.colour)),
      cover: false,
    };
  }
  if (chart.slices?.length) {
    const radius = (Math.min(chart.box.width, chart.box.height) / 2) * scale;
    return {
      marks: chart.slices.map((slice, series) => ({
        type: ChartMarkType.Wedge as const,
        cx: (chart.box.width / 2) * scale,
        cy: (chart.box.height / 2) * scale,
        r: radius,
        inner: chart.type === OcrChartType.Donut ? radius * DONUT_INNER_SHARE : 0,
        from: slice.from,
        to: slice.to,
        series,
      })),
      palette: chart.slices.map(slice => colourHex(slice.colour)),
      cover: true,
    };
  }
  return null;
}

/**
 * A page edit that covers the scanned chart with paper colour and draws the recognised chart over it
 * as vector paths and real text. `scale` turns picture pixels into page points; the page picture
 * underneath stays in the file.
 */
export function ocrChartOverlay(page: number, chart: OcrChart, size: OcrPageSize, pictureWidth: number, font: Uint8Array): PageOverlay {
  const scale = size.width / pictureWidth;
  const drawn = drawnChart(chart, scale);
  if (drawn) {
    const exact = { x: chart.box.x * scale, y: chart.box.y * scale, width: chart.box.width * scale, height: chart.box.height * scale };
    const base = chartOverlay(ocrChartData(chart), exact, font);
    return {
      page,
      cover: drawn.cover ? { ...exact, color: CHART_PAPER_COLOUR } : null,
      image: null,
      chart: { ...base, marks: drawn.marks, palette: drawn.palette },
    };
  }
  const rect = {
    x: chart.box.x * scale - CHART_MARGIN_POINTS,
    y: chart.box.y * scale - CHART_MARGIN_POINTS,
    width: chart.box.width * scale + 2 * CHART_MARGIN_POINTS,
    height: chart.box.height * scale + 2 * CHART_MARGIN_POINTS,
  };
  return { page, cover: { ...rect, color: CHART_PAPER_COLOUR }, image: null, chart: chartOverlay(ocrChartData(chart), rect, font) };
}
