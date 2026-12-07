import type { OcrChartDetector } from './ocr-chart-detector.model';
import type { OcrShapeDetector } from './ocr-shape-detector.model';
import type { OcrTableDetector } from './ocr-table-detector.model';

/** The strategies the layout analysis uses; any of them can be replaced or left empty. */
export interface OcrLayoutDetectors {
  readonly tables: readonly OcrTableDetector[];
  readonly charts: readonly OcrChartDetector[];
  readonly shapes: readonly OcrShapeDetector[];
}
