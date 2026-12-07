import type { ChartData } from '../../types/charts-chart.types';
import { ChartKind } from '../../enums/charts-chart-kind.enum';
import { MAX_CATEGORIES, MAX_SERIES } from '../../constants/charts.constants';

const MAX_VALUE = 1e12;
const MAX_NAME_LENGTH = 40;
const SAMPLE_VALUES = [12, 19, 8, 15];

const ARABIC_INDIC_ZERO = 0x0660;
const EXTENDED_INDIC_ZERO = 0x06f0;

function westernDigits(text: string): string {
  return text.replace(/[٠-٩۰-۹]/g, ch => {
    const code = ch.charCodeAt(0);
    return String(code >= EXTENDED_INDIC_ZERO ? code - EXTENDED_INDIC_ZERO : code - ARABIC_INDIC_ZERO);
  });
}

/**
 * The number typed in a cell: Arabic-Indic digits, a comma or Arabic decimal mark and thousands
 * separators are understood. Anything that is not a number is zero.
 */
export function parseCellValue(text: string): number {
  const clean = westernDigits(text)
    .replace(/[\s٬]/g, '')
    .replace(/٫/g, '.')
    .replace(/,(?=\d{1,2}$)/, '.')
    .replace(/,/g, '');
  const value = Number(clean);
  if (!clean || !Number.isFinite(value)) return 0;
  return Math.min(MAX_VALUE, Math.max(-MAX_VALUE, value));
}

/** A value as it is shown in a cell. */
export function formatCellValue(value: number): string {
  return String(Math.round(value * 100) / 100);
}

const clip = (name: string): string => name.slice(0, MAX_NAME_LENGTH);

/**
 * The data kept inside what a chart can show: one to twelve categories, one to four series, each
 * series with exactly one value per category.
 */
export function clampChart(data: ChartData): ChartData {
  const categories = data.categories.slice(0, MAX_CATEGORIES).map(clip);
  if (!categories.length) categories.push('');
  const series = data.series.slice(0, MAX_SERIES).map(s => ({
    name: clip(s.name),
    values: categories.map((_, i) => Math.min(MAX_VALUE, Math.max(-MAX_VALUE, Number(s.values[i]) || 0))),
  }));
  if (!series.length) series.push({ name: '', values: categories.map(() => 0) });
  return { kind: data.kind, categories, series, ...(data.stacked ? { stacked: true } : {}) };
}

/** A starting chart: four categories and one series; `category` and `series` are the words used to name them. */
export function sampleChart(category: string, series: string, kind = ChartKind.Bar): ChartData {
  return {
    kind,
    categories: SAMPLE_VALUES.map((_, i) => `${category} ${i + 1}`),
    series: [{ name: `${series} 1`, values: SAMPLE_VALUES }],
  };
}

export const canAddCategory = (data: ChartData): boolean => data.categories.length < MAX_CATEGORIES;
export const canRemoveCategory = (data: ChartData): boolean => data.categories.length > 1;
export const canAddSeries = (data: ChartData): boolean => data.series.length < MAX_SERIES;
export const canRemoveSeries = (data: ChartData): boolean => data.series.length > 1;

export function addCategory(data: ChartData, name: string): ChartData {
  if (!canAddCategory(data)) return data;
  return {
    ...data,
    categories: [...data.categories, name],
    series: data.series.map(s => ({ ...s, values: [...s.values, 0] })),
  };
}

export function removeCategory(data: ChartData, index: number): ChartData {
  if (!canRemoveCategory(data) || index < 0 || index >= data.categories.length) return data;
  const without = <T>(list: readonly T[]): T[] => list.filter((_, i) => i !== index);
  return {
    ...data,
    categories: without(data.categories),
    series: data.series.map(s => ({ ...s, values: without(s.values) })),
  };
}

export function addSeries(data: ChartData, name: string): ChartData {
  if (!canAddSeries(data)) return data;
  return {
    ...data,
    series: [...data.series, { name, values: data.categories.map(() => 0) }],
  };
}

export function removeSeries(data: ChartData, index: number): ChartData {
  if (!canRemoveSeries(data) || index < 0 || index >= data.series.length) return data;
  return { ...data, series: data.series.filter((_, i) => i !== index) };
}

export function setCategoryName(data: ChartData, index: number, name: string): ChartData {
  return { ...data, categories: data.categories.map((c, i) => (i === index ? clip(name) : c)) };
}

export function setSeriesName(data: ChartData, index: number, name: string): ChartData {
  return {
    ...data,
    series: data.series.map((s, i) => (i === index ? { ...s, name: clip(name) } : s)),
  };
}

export function setCellValue(
  data: ChartData,
  series: number,
  category: number,
  text: string
): ChartData {
  const value = parseCellValue(text);
  return {
    ...data,
    series: data.series.map((s, i) =>
      i === series ? { ...s, values: s.values.map((v, j) => (j === category ? value : v)) } : s
    ),
  };
}

export function setChartKind(data: ChartData, kind: ChartKind): ChartData {
  return { ...data, kind };
}

/** Whether a chart of this kind shows only the first series (a pie has one ring of slices). */
export const showsOneSeries = (kind: ChartKind): boolean =>
  kind === ChartKind.Pie || kind === ChartKind.Donut;

/** Whether the chart has anything to draw: some value above zero in a series it shows. */
export function hasChartValues(data: ChartData): boolean {
  const shown = showsOneSeries(data.kind) ? data.series.slice(0, 1) : data.series;
  return shown.some(s => s.values.some(v => v > 0));
}
