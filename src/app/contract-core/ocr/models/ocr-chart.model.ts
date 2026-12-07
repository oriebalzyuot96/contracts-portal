import type { OcrChartType } from '../enums/ocr-chart-type.enum';
import type { OcrBox } from './ocr-box.model';
import type { OcrChartBar } from './ocr-chart-bar.model';
import type { OcrChartSlice } from './ocr-chart-slice.model';
import type { OcrChartSeries } from './ocr-chart-series.model';

export interface OcrChart {
  readonly type: OcrChartType;
  readonly box: OcrBox;
  readonly categories: readonly string[];
  readonly series: readonly OcrChartSeries[];
  /** True when the values are read against axis labels; false when they are only relative (largest = 100). */
  readonly calibrated: boolean;
  /** The bars as drawn, for a bar or column chart, so it can be drawn again exactly where it was. */
  readonly bars?: readonly OcrChartBar[];
  /** The slices as drawn, for a pie or donut, in the order of `categories`. */
  readonly slices?: readonly OcrChartSlice[];
}
