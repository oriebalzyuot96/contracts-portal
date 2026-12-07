import { DONUT_HOLE, PIE_FILL, PIE_ROUNDNESS } from '../constants/ocr-chart.constants';
import { OcrChartType } from '../enums/ocr-chart-type.enum';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrChart } from '../models/ocr-chart.model';
import type { OcrChartDetector } from '../models/ocr-chart-detector.model';
import type { OcrColourClass } from '../models/ocr-colour-class.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrLine } from '../models/ocr-line.model';
import { colourClasses } from '../utils/ocr-colour-classes.util';
import { medianGlyphHeight } from '../utils/ocr-glyph-size.util';
import { legendNames, looksLikeSwatch } from '../utils/ocr-legend.util';
import { maskComponents } from '../utils/ocr-mask-components.util';

const inside = (x: number, y: number, boxes: readonly OcrBox[]) => boxes.some(box => x >= box.x && x < box.x + box.width && y >= box.y && y < box.y + box.height);

/**
 * Reads a pie or donut: the coloured pixels (legend swatches left out) form a round disc, and each
 * colour's share of the disc's area is that slice's share. A paper-coloured hole in the middle makes
 * it a donut. Slices are named from the legend when there is one, else numbered.
 */
export class PieChartDetector implements OcrChartDetector {
  detect(image: OcrImage, region: OcrBox, lines: readonly OcrLine[] = []): OcrChart | null {
    const classes = colourClasses(image, region);
    if (classes.length < 2) return null;
    const glyph = medianGlyphHeight(lines);
    const swatches = classes.map(item => maskComponents(item.mask, 3).filter(box => looksLikeSwatch(box, glyph)));
    const counts = classes.map((item, index) => item.count - swatches[index].reduce((sum, box) => sum + box.width * box.height, 0));
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -1;
    let maxY = -1;
    classes.forEach((item, index) => {
      for (let y = region.y; y < Math.min(image.height, region.y + region.height); y++) {
        for (let x = region.x; x < Math.min(image.width, region.x + region.width); x++) {
          if (!item.mask.data[y * image.width + x] || inside(x, y, swatches[index])) continue;
          if (x < minX) minX = x;
          if (x > maxX) maxX = x;
          if (y < minY) minY = y;
          if (y > maxY) maxY = y;
        }
      }
    });
    const total = counts.reduce((sum, count) => sum + Math.max(0, count), 0);
    const width = maxX - minX + 1;
    const height = maxY - minY + 1;
    if (total <= 0 || width < 20 || Math.abs(width - height) / Math.max(width, height) > PIE_ROUNDNESS) return null;
    const radius = (width + height) / 4;
    const disc = Math.PI * radius * radius;
    const donut = this.hollow(image, minX + width / 2, minY + height / 2, radius, classes);
    if (!donut && total < disc * PIE_FILL) return null;
    if (donut && total < disc * (1 - DONUT_HOLE ** 2 * 4) * 0.5) return null;
    const legend = legendNames(classes, lines);
    const order = classes.map((_, index) => index).filter(index => counts[index] > 0).sort((a, b) => counts[b] - counts[a]);
    const middles = this.sliceMiddles(image, classes, swatches, { x: minX, y: minY, width, height });
    return {
      type: donut ? OcrChartType.Donut : OcrChartType.Pie,
      box: { x: minX, y: minY, width, height },
      categories: order.map((index, rank) => legend.get(index) ?? `${rank + 1}`),
      series: [{ colour: 0, name: '', values: order.map(index => Math.round((counts[index] / total) * 1000) / 10) }],
      calibrated: false,
      slices: order.map(index => {
        const extent = (counts[index] / total) * Math.PI * 2;
        return { from: middles[index] - extent / 2, to: middles[index] + extent / 2, colour: classes[index].colour };
      }),
    };
  }

  /**
   * The direction of the middle of each colour's slice, seen from the centre of the disc: the angle
   * of the sum of the unit vectors to its pixels (clockwise from the positive x axis, y down). One
   * pass over the disc's box per colour.
   */
  private sliceMiddles(image: OcrImage, classes: readonly OcrColourClass[], swatches: readonly (readonly OcrBox[])[], disc: OcrBox): number[] {
    const cx = disc.x + disc.width / 2;
    const cy = disc.y + disc.height / 2;
    return classes.map((item, index) => {
      let sumX = 0;
      let sumY = 0;
      for (let y = disc.y; y < disc.y + disc.height; y++) {
        for (let x = disc.x; x < disc.x + disc.width; x++) {
          if (!item.mask.data[y * image.width + x] || inside(x, y, swatches[index])) continue;
          const length = Math.hypot(x - cx, y - cy);
          if (length < 1) continue;
          sumX += (x - cx) / length;
          sumY += (y - cy) / length;
        }
      }
      return Math.atan2(sumY, sumX);
    });
  }

  private hollow(image: OcrImage, cx: number, cy: number, radius: number, classes: readonly OcrColourClass[]): boolean {
    const inner = Math.max(2, Math.round(radius * DONUT_HOLE * 2));
    let drawn = 0;
    let seen = 0;
    for (let dy = -inner; dy <= inner; dy++) {
      for (let dx = -inner; dx <= inner; dx++) {
        if (dx * dx + dy * dy > inner * inner) continue;
        const index = Math.round(cy + dy) * image.width + Math.round(cx + dx);
        seen++;
        if (classes.some(item => item.mask.data[index])) drawn++;
      }
    }
    return seen > 0 && drawn / seen < 0.1;
  }
}
