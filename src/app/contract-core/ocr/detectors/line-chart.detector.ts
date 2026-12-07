import { LINE_MIN_SAMPLES } from '../constants/ocr-line-chart.constants';
import { OcrChartType } from '../enums/ocr-chart-type.enum';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrChart } from '../models/ocr-chart.model';
import type { OcrChartDetector } from '../models/ocr-chart-detector.model';
import type { OcrChartSeries } from '../models/ocr-chart-series.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrLine } from '../models/ocr-line.model';
import { labelRowBelow } from '../utils/ocr-axis-label-row.util';
import { colourClasses } from '../utils/ocr-colour-classes.util';
import { legendNames } from '../utils/ocr-legend.util';
import { chartStrokes } from '../utils/ocr-line-strokes.util';
import { equalSteps } from '../utils/ocr-sample-positions.util';
import { sampleStroke } from '../utils/ocr-stroke-sampling.util';
import { verticalAxisScale } from '../utils/ocr-vertical-axis.util';

const centreX = (line: OcrLine) => line.box.x + line.box.width / 2;
const round = (value: number) => Math.round(value * 100) / 100;

function union(boxes: readonly OcrBox[]): OcrBox {
  const x = Math.min(...boxes.map(box => box.x));
  const y = Math.min(...boxes.map(box => box.y));
  return { x, y, width: Math.max(...boxes.map(box => box.x + box.width)) - x, height: Math.max(...boxes.map(box => box.y + box.height)) - y };
}

/**
 * Reads line charts: each series colour whose pixels form one thin stroke across the plot is a
 * line, sampled at the x positions of the category labels under the plot (or at equal steps when
 * there are none). Values come from a straight line fitted through the numeric labels beside the
 * plot, or are relative (largest = 100) when there are none. Solid bars are not lines. Linear in
 * the region's pixels.
 */
export class LineChartDetector implements OcrChartDetector {
  detect(image: OcrImage, region: OcrBox, lines: readonly OcrLine[]): OcrChart | null {
    const classes = colourClasses(image, region);
    const strokes = chartStrokes(classes, region);
    if (!strokes.length) return null;
    const plot = union(strokes.map(stroke => stroke.box));
    const row = labelRowBelow(lines, plot);
    const labelled = row.length >= LINE_MIN_SAMPLES ? row : [];
    const positions = labelled.length ? labelled.map(centreX) : equalSteps(plot);
    const sampled = strokes.flatMap(stroke => {
      const ys = sampleStroke(stroke, positions);
      return ys ? [{ stroke, ys }] : [];
    });
    if (!sampled.length) return null;
    const scale = verticalAxisScale(lines.filter(line => !labelled.includes(line)), plot);
    const bottom = plot.y + plot.height;
    const raw = sampled.map(item => item.ys.map(y => (scale ? scale.slope * y + scale.intercept : bottom - y)));
    const maximum = Math.max(...raw.flat(), 1);
    const names = legendNames(classes, lines);
    const series: OcrChartSeries[] = sampled.map((item, index) => ({
      colour: item.stroke.colour,
      name: names.get(item.stroke.series) ?? '',
      values: raw[index].map(value => round(scale ? value : (value / maximum) * 100)),
    }));
    return { type: OcrChartType.Line, box: plot, categories: positions.map((_, index) => labelled[index]?.text ?? ''), series, calibrated: scale !== null };
  }
}
