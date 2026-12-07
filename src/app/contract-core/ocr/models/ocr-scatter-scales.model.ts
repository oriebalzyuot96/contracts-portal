import type { AxisScale } from '../utils/ocr-axis-scale.util';

/** The two value-per-pixel lines of a scatter chart: `x` from the numbers under the plot, `y` from the numbers beside it. */
export interface OcrScatterScales {
  readonly x: AxisScale;
  readonly y: AxisScale;
}
