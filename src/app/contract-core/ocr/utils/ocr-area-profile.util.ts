import { AREA_FLAT_SHARE, AREA_HOLE, AREA_TOP_SPREAD, AREA_TRIM } from '../constants/ocr-area-chart.constants';
import { BASELINE_TOLERANCE } from '../constants/ocr-chart.constants';
import { LINE_SAMPLE_RADIUS } from '../constants/ocr-line-chart.constants';
import type { OcrAreaMark } from '../models/ocr-area-mark.model';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrInkMask } from '../models/ocr-ink-mask.model';

/**
 * The top of the fill in every column of a box, measured upwards from the bottom edge: the fill of
 * a column starts within the baseline tolerance of the bottom and ends at the first break longer
 * than a gridline. A column that does not start at the bottom gets -1. Linear in the box's pixels.
 */
export function areaTopProfile(mask: OcrInkMask, box: OcrBox): Int32Array {
  const tops = new Int32Array(box.width).fill(-1);
  const last = box.y + box.height - 1;
  for (let column = 0; column < box.width; column++) {
    const x = box.x + column;
    let y = last;
    while (y >= box.y && last - y <= BASELINE_TOLERANCE && !mask.data[y * mask.width + x]) y--;
    if (y < box.y || last - y > BASELINE_TOLERANCE) continue;
    let top = y;
    let gap = 0;
    for (y = y - 1; y >= box.y && gap <= AREA_HOLE; y--) {
      if (mask.data[y * mask.width + x]) {
        top = y;
        gap = 0;
      } else gap++;
    }
    tops[column] = top;
  }
  return tops;
}

/**
 * True when a top profile is that of an area chart: nearly every column stands on the bottom edge
 * (a flat baseline) and the tops differ by a clear share of the height once the extreme columns at
 * both ends of the sorted tops are left out (a rectangle, even with rounded corners, has a flat
 * top). O(n log n) in the columns.
 */
export function isAreaProfile(tops: Int32Array, height: number): boolean {
  const standing = tops.filter(top => top >= 0).sort();
  if (!standing.length || standing.length < tops.length * AREA_FLAT_SHARE) return false;
  const trim = Math.floor(standing.length * AREA_TRIM);
  return standing[standing.length - 1 - trim] - standing[trim] >= height * AREA_TOP_SPREAD;
}

/**
 * The y of the top of an area at an x position: the mean over the columns around it that stand on
 * the baseline, the nearest column of the area when x lies beside it, and the bottom edge (no
 * height) where the area does not stand. Constant time.
 */
export function areaTopAt(area: OcrAreaMark, x: number): number {
  const { box, tops } = area;
  const centre = Math.min(box.width - 1, Math.max(0, Math.round(x) - box.x));
  let sum = 0;
  let count = 0;
  for (let column = centre - LINE_SAMPLE_RADIUS; column <= centre + LINE_SAMPLE_RADIUS; column++) {
    if (column < 0 || column >= box.width || tops[column] < 0) continue;
    sum += tops[column];
    count++;
  }
  return count ? sum / count : box.y + box.height;
}
