import { OcrChartType } from '../../../ocr/enums/ocr-chart-type.enum';
import type { OcrChart } from '../../../ocr/models/ocr-chart.model';
import { ChartType, type ChartTable } from '../../engine/chart-write';

const TYPES: Record<OcrChartType, ChartType> = {
  [OcrChartType.Column]: ChartType.Column,
  [OcrChartType.StackedColumn]: ChartType.Column,
  [OcrChartType.Bar]: ChartType.Bar,
  [OcrChartType.StackedBar]: ChartType.Bar,
  [OcrChartType.Line]: ChartType.Line,
  [OcrChartType.Pie]: ChartType.Pie,
  [OcrChartType.Donut]: ChartType.Doughnut,
  [OcrChartType.Area]: ChartType.Area,
  [OcrChartType.Scatter]: ChartType.Scatter,
  [OcrChartType.Unknown]: ChartType.Column,
};

/**
 * The values of a recognised chart in the shape the Word chart dialog edits, so the person sees the
 * numbers that were read and can correct them before the chart is made. Categories that could not
 * be read are numbered; series are named by number.
 */
export function ocrChartTable(chart: OcrChart, names: { category: string; series: string }): ChartTable {
  return {
    type: TYPES[chart.type],
    title: '',
    categories: chart.categories.map((name, index) => name || `${names.category} ${index + 1}`),
    series: chart.series.map((series, index) => ({
      name: series.name || `${names.series} ${index + 1}`,
      values: series.values.slice(),
    })),
    legend: chart.series.length > 1 || chart.type === OcrChartType.Pie || chart.type === OcrChartType.Donut,
    labels: chart.type === OcrChartType.Pie || chart.type === OcrChartType.Donut,
    ...(chart.type === OcrChartType.StackedColumn || chart.type === OcrChartType.StackedBar ? { stacked: true } : {}),
  };
}
