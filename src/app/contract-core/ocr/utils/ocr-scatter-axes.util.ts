import { HBAR_AXIS_ROWS } from '../constants/ocr-horizontal-bar.constants';
import { LINE_LABEL_ROW } from '../constants/ocr-line-chart.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrScatterScales } from '../models/ocr-scatter-scales.model';
import { fitAxisScale, parseAxisNumber } from './ocr-axis-scale.util';
import { linesLeftOf } from './ocr-vertical-axis.util';

const centreX = (line: OcrLine) => line.box.x + line.box.width / 2;
const centreY = (line: OcrLine) => line.box.y + line.box.height / 2;

/**
 * The scales of both axes of a scatter chart, from the numbers to the left of the dots (y) and the
 * numbers under them (x). A number in the corner under and to the left of the dots goes to the x
 * axis when it is on the row of the other x numbers, and to the y axis otherwise. Null unless both
 * axes can be fitted. O(n log n) in the lines.
 */
export function scatterAxisScales(lines: readonly OcrLine[], plot: OcrBox): OcrScatterScales | null {
  const numeric = lines.filter(line => parseAxisNumber(line.text) !== null);
  const bottom = plot.y + plot.height;
  const left = new Set(linesLeftOf(numeric, plot));
  const below = numeric.filter(line => line.box.y >= bottom - 2 && line.box.y <= bottom + HBAR_AXIS_ROWS * line.box.height);
  const rowCentres = below.filter(line => !left.has(line)).map(centreY).sort((a, b) => a - b);
  const rowY = rowCentres.length ? rowCentres[rowCentres.length >> 1] : null;
  const onRow = (line: OcrLine) => rowY !== null && Math.abs(centreY(line) - rowY) <= line.box.height * LINE_LABEL_ROW;
  const xLabels = new Set(below.filter(line => !left.has(line) || onRow(line)));
  const yLabels = [...left].filter(line => !xLabels.has(line));
  const x = fitAxisScale([...xLabels], centreX);
  const y = fitAxisScale(yLabels, centreY);
  return x && y ? { x, y } : null;
}
