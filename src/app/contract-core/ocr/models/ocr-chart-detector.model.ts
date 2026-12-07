import type { OcrBox } from './ocr-box.model';
import type { OcrChart } from './ocr-chart.model';
import type { OcrImage } from './ocr-image.model';
import type { OcrLine } from './ocr-line.model';

/** A strategy that reads one kind of chart inside a region; it returns null when the region is not that kind. */
export interface OcrChartDetector {
  detect(image: OcrImage, region: OcrBox, lines: readonly OcrLine[]): OcrChart | null;
}
