import { LINE_MAX_FILL, LINE_MIN_SPAN, LINE_STROKE_SIDE, LINE_THIN_FLOOR, LINE_THIN_SHARE } from '../constants/ocr-line-chart.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrChartStroke } from '../models/ocr-chart-stroke.model';
import type { OcrColourClass } from '../models/ocr-colour-class.model';
import { maskComponents } from './ocr-mask-components.util';
import { filledShare } from './ocr-mask-fill.util';
import { maskWithinRegion } from './ocr-mask-region.util';

/**
 * The line of each series colour: its widest connected blob when that spans a good part of the
 * region and is thin (a sparse diagonal stroke or a flat hairline), not a solid bar. Legend
 * swatches and markers are narrower and are left out. Linear in the region's pixels.
 */
export function chartStrokes(classes: readonly OcrColourClass[], region: OcrBox): OcrChartStroke[] {
  const thin = Math.max(LINE_THIN_FLOOR, region.height * LINE_THIN_SHARE);
  const strokes: OcrChartStroke[] = [];
  classes.forEach((item, series) => {
    const mask = maskWithinRegion(item.mask, region);
    let widest: OcrBox | null = null;
    for (const box of maskComponents(mask, LINE_STROKE_SIDE)) {
      if (!widest || box.width > widest.width) widest = box;
    }
    if (!widest || widest.width < region.width * LINE_MIN_SPAN) return;
    if (widest.height > thin && filledShare(mask, widest) > LINE_MAX_FILL) return;
    strokes.push({ series, colour: item.colour, mask, box: widest });
  });
  return strokes;
}
