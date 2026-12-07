import { BAR_FILL, BASELINE_TOLERANCE, MIN_BAR_SIDE } from '../constants/ocr-chart.constants';
import { OcrChartType } from '../enums/ocr-chart-type.enum';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrChart } from '../models/ocr-chart.model';
import type { OcrChartDetector } from '../models/ocr-chart-detector.model';
import type { OcrChartSeries } from '../models/ocr-chart-series.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrLine } from '../models/ocr-line.model';
import { fitAxisScale, parseAxisNumber } from '../utils/ocr-axis-scale.util';
import { colourClasses } from '../utils/ocr-colour-classes.util';
import { darkBarMarks, darkBarSide } from '../utils/ocr-dark-bars.util';
import { medianGlyphHeight } from '../utils/ocr-glyph-size.util';
import { legendNames, looksLikeSwatch } from '../utils/ocr-legend.util';
import { maskComponents } from '../utils/ocr-mask-components.util';

interface Bar {
  readonly box: OcrBox;
  readonly colour: number;
  readonly series: number;
  /** The patch is small and square enough to be a legend swatch; it counts as a bar only when it stands on the baseline of the others. */
  readonly swatchLike?: boolean;
}

function filled(mask: Uint8Array, width: number, box: OcrBox): number {
  let count = 0;
  for (let y = box.y; y < box.y + box.height; y++) {
    for (let x = box.x; x < box.x + box.width; x++) count += mask[y * width + x];
  }
  return count / (box.width * box.height);
}

const centreX = (box: OcrBox) => box.x + box.width / 2;
const same = (a: number, b: number) => Math.abs(a - b) <= BASELINE_TOLERANCE;

/**
 * Reads column, bar and stacked-column charts (a short bar can be as small as a legend swatch; it
 * is a bar when it stands on the baseline the taller bars stand on): each colour is a series, each solid rectangle of
 * it a bar, bars standing on a common baseline are columns. A region without coloured bars is read
 * from its black or dark grey bars instead, as one series. Values come from the bar heights,
 * scaled by a straight line fitted through the numeric axis labels (or relative when there are
 * none). Labels under the columns name the categories. Linear in the region's pixels.
 */
export class BarChartDetector implements OcrChartDetector {
  detect(image: OcrImage, region: OcrBox, lines: readonly OcrLine[]): OcrChart | null {
    const classes = colourClasses(image, region);
    const glyph = medianGlyphHeight(lines);
    const coloured: Bar[] = [];
    classes.forEach((item, series) => {
      for (const box of maskComponents({ ...item.mask, data: this.within(item.mask.data, image.width, image.height, region) }, MIN_BAR_SIDE)) {
        if (filled(item.mask.data, image.width, box) >= BAR_FILL) coloured.push({ box, colour: item.colour, series, swatchLike: looksLikeSwatch(box, glyph) });
      }
    });
    const dark: Bar[] = coloured.some(bar => !bar.swatchLike) ? [] : darkBarMarks(image, region, darkBarSide(lines));
    const candidates = dark.length ? dark : coloured;
    const names = dark.length ? new Map<number, string>() : legendNames(classes, lines);
    const solid = candidates.filter(bar => !bar.swatchLike);
    if (solid.length < 2) return null;
    const baseline = this.mostCommon(solid.map(bar => bar.box.y + bar.box.height));
    const bars = candidates.filter(bar => !bar.swatchLike || same(bar.box.y + bar.box.height, baseline));
    const standing = bars.filter(bar => same(bar.box.y + bar.box.height, baseline));
    const stacked = bars.filter(bar => !same(bar.box.y + bar.box.height, baseline) && standing.some(base => Math.abs(centreX(base.box) - centreX(bar.box)) <= BASELINE_TOLERANCE * 2));
    if (standing.length < 2 || standing.length + stacked.length < bars.length * 0.7) return null;
    return this.columns([...standing, ...stacked], baseline, region, lines, stacked.length > 0, names);
  }

  /** The number written just above each bar (its data label), when every bar has one. Bars x lines. */
  private dataLabels(bars: readonly Bar[], lines: readonly OcrLine[]): Map<Bar, number> | null {
    const reach = Math.max(medianGlyphHeight(lines), 12) * 3;
    const found = new Map<Bar, number>();
    for (const bar of bars) {
      for (const line of lines) {
        const value = parseAxisNumber(line.text);
        if (value === null) continue;
        const centre = line.box.x + line.box.width / 2;
        const bottom = line.box.y + line.box.height;
        if (centre >= bar.box.x && centre <= bar.box.x + bar.box.width && bottom <= bar.box.y + BASELINE_TOLERANCE && bottom >= bar.box.y - reach) {
          found.set(bar, value);
          break;
        }
      }
    }
    return found.size === bars.length ? found : null;
  }

  private within(data: Uint8Array, width: number, height: number, region: OcrBox): Uint8Array {
    const out = new Uint8Array(data.length);
    for (let y = Math.max(0, region.y); y < Math.min(height, region.y + region.height); y++) {
      const row = y * width;
      out.set(data.subarray(row + region.x, row + Math.min(width, region.x + region.width)), row + region.x);
    }
    return out;
  }

  private mostCommon(values: readonly number[]): number {
    const counts = new Map<number, number>();
    let best = values[0];
    for (const value of values) {
      const key = Math.round(value / (BASELINE_TOLERANCE * 2)) * BASELINE_TOLERANCE * 2;
      const next = (counts.get(key) ?? 0) + 1;
      counts.set(key, next);
      if (next > (counts.get(Math.round(best / (BASELINE_TOLERANCE * 2)) * BASELINE_TOLERANCE * 2) ?? 0)) best = value;
    }
    return best;
  }

  private columns(bars: readonly Bar[], baseline: number, region: OcrBox, lines: readonly OcrLine[], stacked: boolean, names: ReadonlyMap<number, string>): OcrChart {
    const ordered = bars.slice().sort((a, b) => centreX(a.box) - centreX(b.box));
    const categories: number[] = [];
    for (const bar of ordered) {
      const last = categories[categories.length - 1];
      if (last === undefined || Math.abs(centreX(bar.box) - last) > BASELINE_TOLERANCE * 2) categories.push(centreX(bar.box));
    }
    const centre = (line: OcrLine) => line.box.y + line.box.height / 2;
    const left = lines.filter(line => line.box.x + line.box.width <= region.x + region.width * 0.2 + 1 && line.box.x >= region.x - 200);
    const right = lines.filter(line => line.box.x >= region.x + region.width * 0.8 - 1 && line.box.x <= region.x + region.width + 200);
    const written = stacked ? null : this.dataLabels(bars, lines);
    const scale = written ? null : (fitAxisScale(left, centre) ?? fitAxisScale(right, centre));
    const toValue = (pixels: number) => (scale ? Math.abs(scale.slope) * pixels : pixels);
    const colours = [...new Set(bars.map(bar => bar.series))].sort((a, b) => a - b);
    const series: OcrChartSeries[] = colours.map(index => {
      const mine = bars.filter(bar => bar.series === index);
      return {
        colour: mine[0].colour,
        name: names.get(index) ?? '',
        values: categories.map(x => {
          const bar = mine.find(candidate => Math.abs(centreX(candidate.box) - x) <= BASELINE_TOLERANCE * 2);
          return bar ? (written?.get(bar) ?? toValue(bar.box.height)) : 0;
        }),
      };
    });
    const top = Math.min(...bars.map(bar => bar.box.y));
    const maximum = Math.max(...series.flatMap(item => item.values), 1);
    const relative = scale || written ? series : series.map(item => ({ ...item, values: item.values.map(value => Math.round((value / maximum) * 1000) / 10) }));
    const below = lines.filter(line => line.box.y >= baseline - 2 && line.box.y <= baseline + 12 * line.box.height);
    return {
      type: stacked ? OcrChartType.StackedColumn : OcrChartType.Column,
      box: { x: Math.min(...bars.map(bar => bar.box.x)), y: top, width: Math.max(...bars.map(bar => bar.box.x + bar.box.width)) - Math.min(...bars.map(bar => bar.box.x)), height: baseline - top },
      categories: categories.map(x => below.find(line => x >= line.box.x - 8 && x <= line.box.x + line.box.width + 8)?.text ?? ''),
      series: relative.map(item => ({ ...item, values: item.values.map(value => Math.round(value * 100) / 100) })),
      calibrated: scale !== null || written !== null,
      bars: bars.map(bar => ({ box: bar.box, colour: bar.colour })),
    };
  }
}
