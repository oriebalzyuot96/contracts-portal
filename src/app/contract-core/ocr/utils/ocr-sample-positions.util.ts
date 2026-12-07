import { LINE_DEFAULT_STEPS } from '../constants/ocr-line-chart.constants';
import type { OcrBox } from '../models/ocr-box.model';

/** Equally spaced x positions from the first to the last column of a plot, for a chart without category labels. Constant time. */
export function equalSteps(plot: OcrBox): number[] {
  return Array.from({ length: LINE_DEFAULT_STEPS }, (_, index) => plot.x + ((plot.width - 1) * index) / (LINE_DEFAULT_STEPS - 1));
}
