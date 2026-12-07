import { BAR_FILL, MIN_BAR_SIDE } from '../constants/ocr-chart.constants';
import type { OcrBarMark } from '../models/ocr-bar-mark.model';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrColourClass } from '../models/ocr-colour-class.model';
import { looksLikeSwatch } from './ocr-legend.util';
import { maskComponents } from './ocr-mask-components.util';
import { filledShare } from './ocr-mask-fill.util';
import { maskWithinRegion } from './ocr-mask-region.util';

/** Every solid rectangle of every series colour inside the region that is not a legend swatch. Linear in the region's pixels. */
export function barMarks(classes: readonly OcrColourClass[], region: OcrBox, glyph: number): OcrBarMark[] {
  const marks: OcrBarMark[] = [];
  classes.forEach((item, series) => {
    const mask = maskWithinRegion(item.mask, region);
    for (const box of maskComponents(mask, MIN_BAR_SIDE)) {
      if (!looksLikeSwatch(box, glyph) && filledShare(mask, box) >= BAR_FILL) marks.push({ box, colour: item.colour, series });
    }
  });
  return marks;
}
