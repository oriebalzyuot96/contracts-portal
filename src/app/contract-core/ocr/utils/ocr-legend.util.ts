import { LABEL_REACH, SWATCH_ASPECT_MAX, SWATCH_ASPECT_MIN, SWATCH_FALLBACK_MAX, SWATCH_MAX, SWATCH_MIN } from '../constants/ocr-legend.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrColourClass } from '../models/ocr-colour-class.model';
import type { OcrLine } from '../models/ocr-line.model';
import { medianGlyphHeight } from './ocr-glyph-size.util';
import { maskComponents } from './ocr-mask-components.util';

/** True when a patch of this size and shape could be a legend swatch. */
export function looksLikeSwatch(box: OcrBox, glyph: number): boolean {
  const short = Math.min(box.width, box.height);
  const long = Math.max(box.width, box.height);
  const aspect = box.width / box.height;
  const small = glyph > 0 ? short >= glyph * SWATCH_MIN && long <= glyph * SWATCH_MAX : long <= SWATCH_FALLBACK_MAX;
  return small && aspect >= SWATCH_ASPECT_MIN && aspect <= SWATCH_ASPECT_MAX;
}

/** The text line level with a swatch and nearest to it on either side, or null. */
function labelFor(swatch: OcrBox, lines: readonly OcrLine[]): OcrLine | null {
  const middle = swatch.y + swatch.height / 2;
  let best: OcrLine | null = null;
  let bestGap = swatch.width * LABEL_REACH;
  for (const line of lines) {
    if (middle < line.box.y || middle > line.box.y + line.box.height) continue;
    const right = line.box.x - (swatch.x + swatch.width);
    const left = swatch.x - (line.box.x + line.box.width);
    const gap = right >= -2 ? right : left >= -2 ? left : Infinity;
    if (gap < bestGap) {
      best = line;
      bestGap = gap;
    }
  }
  return best;
}

/**
 * Names the series of a chart from its legend: every colour's small solid patch is a swatch, and the
 * text line level with it (on its right, or on its left for right-to-left charts) is the name.
 * Keys are indexes into `classes`. Linear in the region's pixels plus swatches x lines.
 */
export function legendNames(classes: readonly OcrColourClass[], lines: readonly OcrLine[]): Map<number, string> {
  const names = new Map<number, string>();
  if (!lines.length) return names;
  const glyph = medianGlyphHeight(lines) || lines.reduce((sum, line) => sum + line.box.height, 0) / lines.length;
  classes.forEach((item, index) => {
    for (const box of maskComponents(item.mask, 3)) {
      if (!looksLikeSwatch(box, glyph)) continue;
      const label = labelFor(box, lines);
      if (label) {
        names.set(index, label.text);
        return;
      }
    }
  });
  return names;
}
