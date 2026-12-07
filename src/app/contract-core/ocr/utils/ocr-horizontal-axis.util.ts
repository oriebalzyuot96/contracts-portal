import { HBAR_AXIS_ROWS } from '../constants/ocr-horizontal-bar.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrLine } from '../models/ocr-line.model';
import { fitAxisScale, type AxisScale } from './ocr-axis-scale.util';

const centreX = (line: OcrLine) => line.box.x + line.box.width / 2;

/** The value-per-pixel line of a horizontal axis, from numeric labels below the plot or else above it. Linear in the lines. */
export function horizontalAxisScale(lines: readonly OcrLine[], plot: OcrBox): AxisScale | null {
  const bottom = plot.y + plot.height;
  const below = lines.filter(line => line.box.y >= bottom - 2 && line.box.y <= bottom + HBAR_AXIS_ROWS * line.box.height);
  const above = lines.filter(line => line.box.y + line.box.height <= plot.y + 2 && line.box.y + line.box.height >= plot.y - HBAR_AXIS_ROWS * line.box.height);
  return fitAxisScale(below, centreX) ?? fitAxisScale(above, centreX);
}
