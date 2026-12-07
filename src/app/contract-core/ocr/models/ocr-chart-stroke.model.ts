import type { OcrBox } from './ocr-box.model';
import type { OcrInkMask } from './ocr-ink-mask.model';

/** The thin, wide mark of one series colour that is the line of a line chart. */
export interface OcrChartStroke {
  readonly series: number;
  readonly colour: number;
  readonly mask: OcrInkMask;
  readonly box: OcrBox;
}
