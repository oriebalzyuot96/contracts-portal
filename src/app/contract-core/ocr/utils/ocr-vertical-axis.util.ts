import { VAXIS_INSIDE_SHARE, VAXIS_REACH_WIDTHS } from '../constants/ocr-vertical-axis.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrLine } from '../models/ocr-line.model';
import { fitAxisScale, type AxisScale } from './ocr-axis-scale.util';

const centreY = (line: OcrLine) => line.box.y + line.box.height / 2;

/** The lines that sit to the left of a plot, where the labels of its value axis are. Linear in the lines. */
export function linesLeftOf(lines: readonly OcrLine[], plot: OcrBox): OcrLine[] {
  return lines.filter(line => line.box.x + line.box.width <= plot.x + plot.width * VAXIS_INSIDE_SHARE && line.box.x >= plot.x - plot.width * VAXIS_REACH_WIDTHS);
}

/** The value-per-pixel line of a vertical axis, from numeric labels to the left of the plot or else to its right. Linear in the lines. */
export function verticalAxisScale(lines: readonly OcrLine[], plot: OcrBox): AxisScale | null {
  const right = lines.filter(
    line => line.box.x >= plot.x + plot.width * (1 - VAXIS_INSIDE_SHARE) && line.box.x <= plot.x + plot.width * (1 + VAXIS_REACH_WIDTHS)
  );
  return fitAxisScale(linesLeftOf(lines, plot), centreY) ?? fitAxisScale(right, centreY);
}
