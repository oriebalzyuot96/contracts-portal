import { LINE_MIN_SAMPLES, LINE_SAMPLE_RADIUS } from '../constants/ocr-line-chart.constants';
import type { OcrChartStroke } from '../models/ocr-chart-stroke.model';

/** The mean y of the stroke's pixels in the columns around x, or null where the stroke is absent. */
function strokeCentre(stroke: OcrChartStroke, x: number): number | null {
  const { box, mask } = stroke;
  let sum = 0;
  let count = 0;
  for (let column = x - LINE_SAMPLE_RADIUS; column <= x + LINE_SAMPLE_RADIUS; column++) {
    if (column < box.x || column >= box.x + box.width) continue;
    for (let y = box.y; y < box.y + box.height; y++) {
      if (mask.data[y * mask.width + column]) {
        sum += y;
        count++;
      }
    }
  }
  return count > 0 ? sum / count : null;
}

/**
 * The stroke's centre y at each x position. A position the stroke does not reach takes the value
 * of the nearest one before it (or after it, at the start). Null when fewer than the minimum
 * number of positions are reached at all. Linear in positions x stroke height.
 */
export function sampleStroke(stroke: OcrChartStroke, positions: readonly number[]): number[] | null {
  const found = positions.map(x => strokeCentre(stroke, Math.round(x)));
  if (found.filter(value => value !== null).length < LINE_MIN_SAMPLES) return null;
  const first = found.find(value => value !== null) as number;
  let previous = first;
  return found.map(value => {
    previous = value ?? previous;
    return previous;
  });
}
