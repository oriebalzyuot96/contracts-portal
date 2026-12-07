import { AREA_MIN_SIDE, AREA_MIN_SPAN } from '../constants/ocr-area-chart.constants';
import { LINE_MIN_SAMPLES } from '../constants/ocr-line-chart.constants';
import { OcrChartType } from '../enums/ocr-chart-type.enum';
import type { OcrAreaMark } from '../models/ocr-area-mark.model';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrChart } from '../models/ocr-chart.model';
import type { OcrChartDetector } from '../models/ocr-chart-detector.model';
import type { OcrChartSeries } from '../models/ocr-chart-series.model';
import type { OcrColourClass } from '../models/ocr-colour-class.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrLine } from '../models/ocr-line.model';
import { areaTopAt, areaTopProfile, isAreaProfile } from '../utils/ocr-area-profile.util';
import { labelRowBelow } from '../utils/ocr-axis-label-row.util';
import { union } from '../utils/ocr-box.util';
import { colourClasses } from '../utils/ocr-colour-classes.util';
import { legendNames } from '../utils/ocr-legend.util';
import { maskComponents } from '../utils/ocr-mask-components.util';
import { equalSteps } from '../utils/ocr-sample-positions.util';
import { verticalAxisScale } from '../utils/ocr-vertical-axis.util';

const centreX = (line: OcrLine) => line.box.x + line.box.width / 2;
const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Reads area charts: a series colour whose largest blob is one wide solid region with a flat
 * bottom edge and a top edge that rises and falls. The height of the top edge is sampled at the x
 * positions of the category labels under the plot (or at equal steps when there are none) and
 * scaled like a line chart: through the numeric labels beside the plot, or relative (largest = 100)
 * when there are none. Only areas that stand on the baseline are read, so of stacked areas the
 * lowest one. A plain rectangle is not an area chart. Linear in the region's pixels.
 */
export class AreaChartDetector implements OcrChartDetector {
  detect(image: OcrImage, region: OcrBox, lines: readonly OcrLine[]): OcrChart | null {
    const classes = colourClasses(image, region);
    const areas = classes.flatMap((item, series) => this.area(item, series, region));
    if (!areas.length) return null;
    const plot = union(areas.map(area => area.box));
    const row = labelRowBelow(lines, plot);
    const labelled = row.length >= LINE_MIN_SAMPLES ? row : [];
    const positions = labelled.length ? labelled.map(centreX) : equalSteps(plot);
    const scale = verticalAxisScale(
      lines.filter(line => !labelled.includes(line)),
      plot
    );
    const bottom = plot.y + plot.height;
    const raw = areas.map(area => positions.map(x => areaTopAt(area, x)).map(y => (scale ? scale.slope * y + scale.intercept : bottom - y)));
    const maximum = Math.max(...raw.flat(), 1);
    const names = legendNames(classes, lines);
    const series: OcrChartSeries[] = areas.map((area, index) => ({
      colour: area.colour,
      name: names.get(area.series) ?? '',
      values: raw[index].map(value => round(scale ? value : (value / maximum) * 100)),
    }));
    return { type: OcrChartType.Area, box: plot, categories: positions.map((_, index) => labelled[index]?.text ?? ''), series, calibrated: scale !== null };
  }

  /** The filled region of one colour, when its largest blob is wide enough and has the profile of an area. */
  private area(item: OcrColourClass, series: number, region: OcrBox): OcrAreaMark[] {
    let largest: OcrBox | null = null;
    for (const box of maskComponents(item.mask, AREA_MIN_SIDE)) {
      if (!largest || box.width * box.height > largest.width * largest.height) largest = box;
    }
    if (!largest || largest.width < region.width * AREA_MIN_SPAN) return [];
    const tops = areaTopProfile(item.mask, largest);
    return isAreaProfile(tops, largest.height) ? [{ series, colour: item.colour, box: largest, tops }] : [];
  }
}
