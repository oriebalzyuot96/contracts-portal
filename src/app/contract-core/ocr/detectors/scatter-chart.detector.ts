import { OcrChartType } from '../enums/ocr-chart-type.enum';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrChart } from '../models/ocr-chart.model';
import type { OcrChartDetector } from '../models/ocr-chart-detector.model';
import type { OcrChartSeries } from '../models/ocr-chart-series.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrScatterPoint } from '../models/ocr-scatter-point.model';
import { union } from '../utils/ocr-box.util';
import { colourClasses } from '../utils/ocr-colour-classes.util';
import { legendNames } from '../utils/ocr-legend.util';
import { scatterAxisScales } from '../utils/ocr-scatter-axes.util';
import { scatterDots } from '../utils/ocr-scatter-dots.util';

const round = (value: number) => Math.round(value * 100) / 100;

/**
 * Reads scatter charts: each series colour whose blobs are loose dots is a series, each dot a
 * point. The points are given in x order: `categories` holds the x values as text and each series
 * holds the y value of its point at that x (0 where a series has no point there). Both are read
 * against the numeric labels under and beside the plot when both axes have them; otherwise both are
 * relative, 0 to 100 across the dots. Linear in the region's pixels, O(n log n) in the dots.
 */
export class ScatterChartDetector implements OcrChartDetector {
  detect(image: OcrImage, region: OcrBox, lines: readonly OcrLine[]): OcrChart | null {
    const classes = colourClasses(image, region);
    const points: OcrScatterPoint[] = [];
    const boxes: OcrBox[] = [];
    classes.forEach((item, series) => {
      for (const box of scatterDots(item.mask, region) ?? []) {
        boxes.push(box);
        points.push({ series, colour: item.colour, x: box.x + box.width / 2, y: box.y + box.height / 2 });
      }
    });
    if (!points.length) return null;
    const plot = union(boxes);
    const read = this.values(points, lines, plot);
    const ordered = points.map((point, index) => ({ point, ...read.at(index) })).sort((a, b) => a.x - b.x);
    const categories: number[] = [];
    const rows: Map<number, number>[] = [];
    for (const item of ordered) {
      const last = rows.length - 1;
      if (last >= 0 && categories[last] === item.x && !rows[last].has(item.point.series)) rows[last].set(item.point.series, item.y);
      else {
        categories.push(item.x);
        rows.push(new Map<number, number>([[item.point.series, item.y]]));
      }
    }
    const names = legendNames(classes, lines);
    const colours = new Map<number, number>(points.map((point): [number, number] => [point.series, point.colour]));
    const series: OcrChartSeries[] = [...colours.keys()]
      .sort((a, b) => a - b)
      .map(index => ({ colour: colours.get(index) ?? 0, name: names.get(index) ?? '', values: rows.map(row => row.get(index) ?? 0) }));
    return { type: OcrChartType.Scatter, box: plot, categories: categories.map(String), series, calibrated: read.calibrated };
  }

  /** How a dot centre becomes a pair of values: through the axis scales, or else relative to the span of the dot centres. */
  private values(points: readonly OcrScatterPoint[], lines: readonly OcrLine[], plot: OcrBox): { calibrated: boolean; at: (index: number) => { x: number; y: number } } {
    const scales = scatterAxisScales(lines, plot);
    if (scales) {
      return {
        calibrated: true,
        at: index => ({ x: round(scales.x.slope * points[index].x + scales.x.intercept), y: round(scales.y.slope * points[index].y + scales.y.intercept) }),
      };
    }
    const xs = points.map(point => point.x);
    const ys = points.map(point => point.y);
    const left = Math.min(...xs);
    const low = Math.max(...ys);
    const width = Math.max(Math.max(...xs) - left, 1);
    const height = Math.max(low - Math.min(...ys), 1);
    return {
      calibrated: false,
      at: index => ({ x: round(((points[index].x - left) / width) * 100), y: round(((low - points[index].y) / height) * 100) }),
    };
  }
}
