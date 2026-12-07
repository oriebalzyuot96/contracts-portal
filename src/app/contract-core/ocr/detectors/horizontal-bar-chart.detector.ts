import { BASELINE_TOLERANCE } from '../constants/ocr-chart.constants';
import { HBAR_LABEL_REACH, HBAR_MIN_BARS, HBAR_STANDING_SHARE } from '../constants/ocr-horizontal-bar.constants';
import { OcrChartType } from '../enums/ocr-chart-type.enum';
import type { OcrBarMark } from '../models/ocr-bar-mark.model';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrChart } from '../models/ocr-chart.model';
import type { OcrChartDetector } from '../models/ocr-chart-detector.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrLine } from '../models/ocr-line.model';
import { barMarks } from '../utils/ocr-bar-marks.util';
import { colourClasses } from '../utils/ocr-colour-classes.util';
import { mostCommonValue } from '../utils/ocr-common-value.util';
import { medianGlyphHeight } from '../utils/ocr-glyph-size.util';
import { horizontalAxisScale } from '../utils/ocr-horizontal-axis.util';
import { legendNames } from '../utils/ocr-legend.util';
import { rowLabels } from '../utils/ocr-row-labels.util';

const centreY = (box: OcrBox) => box.y + box.height / 2;
const round = (value: number) => Math.round(value * 100) / 100;

function union(boxes: readonly OcrBox[]): OcrBox {
  const x = Math.min(...boxes.map(box => box.x));
  const y = Math.min(...boxes.map(box => box.y));
  return { x, y, width: Math.max(...boxes.map(box => box.x + box.width)) - x, height: Math.max(...boxes.map(box => box.y + box.height)) - y };
}

/**
 * Reads horizontal bar charts: solid rectangles of a series colour that start on a common left
 * edge. Values come from the bar widths, scaled by a straight line fitted through the numeric
 * labels under (or over) the plot, or relative when there are none. Text to the left of each row
 * (to the right for right-to-left charts) names the categories. Linear in the region's pixels.
 */
export class HorizontalBarChartDetector implements OcrChartDetector {
  detect(image: OcrImage, region: OcrBox, lines: readonly OcrLine[]): OcrChart | null {
    const classes = colourClasses(image, region);
    const bars = barMarks(classes, region, medianGlyphHeight(lines));
    if (bars.length < HBAR_MIN_BARS) return null;
    const base = this.standingBars(bars);
    const standing = this.withStacked(base, bars);
    const stacked = standing.length > base.length;
    if (standing.length < HBAR_MIN_BARS || standing.length < bars.length * HBAR_STANDING_SHARE) return null;
    return this.read(standing, region, lines, legendNames(classes, lines), stacked);
  }

  /** The bars that stand on a common left edge, or on a common right edge (bars that grow to the left), whichever holds more. */
  private standingBars(bars: readonly OcrBarMark[]): OcrBarMark[] {
    const tolerance = BASELINE_TOLERANCE * 2;
    const start = mostCommonValue(bars.map(bar => bar.box.x), tolerance);
    const end = mostCommonValue(bars.map(bar => bar.box.x + bar.box.width), tolerance);
    const fromStart = bars.filter(bar => Math.abs(bar.box.x - start) <= BASELINE_TOLERANCE);
    const fromEnd = bars.filter(bar => Math.abs(bar.box.x + bar.box.width - end) <= BASELINE_TOLERANCE);
    return fromEnd.length > fromStart.length ? fromEnd : fromStart;
  }

  /**
   * Adds the segments that continue a standing bar along its row (stacked bars): each touches the
   * end of the one before it. They are read as one value each, in their own series. O(n log n).
   */
  private withStacked(standing: readonly OcrBarMark[], bars: readonly OcrBarMark[]): OcrBarMark[] {
    const taken = new Set(standing);
    const tolerance = BASELINE_TOLERANCE * 2;
    const others = bars.filter(bar => !taken.has(bar)).sort((a, b) => a.box.x - b.box.x);
    const ends = standing.map(bar => ({ y: centreY(bar.box), end: bar.box.x + bar.box.width }));
    const result = [...standing];
    for (const bar of others) {
      const row = ends.find(item => Math.abs(item.y - centreY(bar.box)) <= tolerance && Math.abs(bar.box.x - item.end) <= tolerance);
      if (!row) continue;
      row.end = bar.box.x + bar.box.width;
      result.push(bar);
    }
    return result;
  }

  private rows(bars: readonly OcrBarMark[]): OcrBox[][] {
    const groups: OcrBox[][] = [];
    let last = -Infinity;
    for (const bar of bars.slice().sort((a, b) => centreY(a.box) - centreY(b.box))) {
      if (centreY(bar.box) - last > BASELINE_TOLERANCE * 2) groups.push([]);
      groups[groups.length - 1].push(bar.box);
      last = centreY(bar.box);
    }
    return groups;
  }

  private read(bars: readonly OcrBarMark[], region: OcrBox, lines: readonly OcrLine[], names: ReadonlyMap<number, string>, stacked: boolean): OcrChart {
    const rows = this.rows(bars);
    const centres = rows.map(row => centreY(row[0]));
    const plot = union(bars.map(bar => bar.box));
    const scale = horizontalAxisScale(lines, plot);
    const toValue = (pixels: number) => (scale ? Math.abs(scale.slope) * pixels : pixels);
    const colours = [...new Set(bars.map(bar => bar.series))].sort((a, b) => a - b);
    const raw = colours.map(index => {
      const mine = bars.filter(bar => bar.series === index);
      const values = centres.map(y => {
        const bar = mine.find(candidate => Math.abs(centreY(candidate.box) - y) <= BASELINE_TOLERANCE * 2);
        return bar ? toValue(bar.box.width) : 0;
      });
      return { colour: mine[0].colour, name: names.get(index) ?? '', values };
    });
    const maximum = Math.max(...raw.flatMap(item => item.values), 1);
    return {
      type: stacked ? OcrChartType.StackedBar : OcrChartType.Bar,
      box: plot,
      categories: rowLabels(rows.map(union), lines, region.width * HBAR_LABEL_REACH),
      series: raw.map(item => ({ ...item, values: item.values.map(value => round(scale ? value : (value / maximum) * 100)) })),
      calibrated: scale !== null,
      bars: bars.map(bar => ({ box: bar.box, colour: bar.colour })),
    };
  }
}
