import { BASELINE_TOLERANCE } from '../constants/ocr-chart.constants';
import {
  SCATTER_ALIGNED_SHARE,
  SCATTER_DOT_ASPECT,
  SCATTER_DOT_FILL,
  SCATTER_DOT_MAX_SHARE,
  SCATTER_DOT_SHARE,
  SCATTER_MIN_DOT,
  SCATTER_MIN_DOTS,
  SCATTER_SIZE_RATIO,
} from '../constants/ocr-scatter.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrInkMask } from '../models/ocr-ink-mask.model';
import { mostCommonValue } from './ocr-common-value.util';
import { maskComponents } from './ocr-mask-components.util';
import { filledShare } from './ocr-mask-fill.util';

const longSide = (box: OcrBox) => Math.max(box.width, box.height);

/** True when most of the values agree: the marks stand on one line. Linear. */
function aligned(values: readonly number[]): boolean {
  const common = mostCommonValue(values, BASELINE_TOLERANCE * 2);
  return values.filter(value => Math.abs(value - common) <= BASELINE_TOLERANCE).length > values.length * SCATTER_ALIGNED_SHARE;
}

/**
 * The dots of a scatter chart among the blobs of one colour: small solid marks about as wide as
 * tall and about one size, which make up most of the colour's blobs and do not stand on a common
 * baseline or a common left edge (a legend row, a bullet list, a dotted rule). Null when the colour
 * is not a set of scattered dots. Linear in the mask's pixels, O(n log n) in the blobs.
 */
export function scatterDots(mask: OcrInkMask, region: OcrBox): OcrBox[] | null {
  const parts = maskComponents(mask, SCATTER_MIN_DOT);
  const limit = Math.min(region.width, region.height) * SCATTER_DOT_MAX_SHARE;
  const round = parts.filter(
    box => longSide(box) <= limit && Math.min(box.width, box.height) / longSide(box) >= SCATTER_DOT_ASPECT && filledShare(mask, box) >= SCATTER_DOT_FILL
  );
  if (round.length < SCATTER_MIN_DOTS) return null;
  const sides = round.map(longSide).sort((a, b) => a - b);
  const middle = sides[sides.length >> 1];
  const dots = round.filter(box => longSide(box) >= middle * SCATTER_SIZE_RATIO && longSide(box) * SCATTER_SIZE_RATIO <= middle);
  if (dots.length < SCATTER_MIN_DOTS || dots.length < parts.length * SCATTER_DOT_SHARE) return null;
  if (aligned(dots.map(box => box.y + box.height)) || aligned(dots.map(box => box.x))) return null;
  return dots;
}
