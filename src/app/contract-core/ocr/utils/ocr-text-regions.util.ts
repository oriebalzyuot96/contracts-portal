import { OcrBox } from '../models/ocr-box.model';
import type { OcrRegionRules } from '../models/ocr-region-rules.model';
import { DEFAULT_REGION_RULES } from '../constants/ocr-text-regions.constants';

/**
 * Turns the detector's probability map into text-line boxes (in map pixels). Each connected blob
 * of text pixels becomes one box. A single pass labels blobs with an explicit stack, so the cost
 * is linear in the number of pixels and memory is one Int32 per pixel.
 */
export function textRegions(
  probabilities: ArrayLike<number>,
  width: number,
  height: number,
  rules: OcrRegionRules = DEFAULT_REGION_RULES
): OcrBox[] {
  const visited = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  const boxes: OcrBox[] = [];
  for (let seed = 0; seed < visited.length; seed++) {
    if (visited[seed] || probabilities[seed] <= rules.pixelThreshold) {
      continue;
    }
    let top = 0;
    stack[top++] = seed;
    visited[seed] = 1;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    let sum = 0;
    let count = 0;
    while (top > 0) {
      const pixel = stack[--top];
      const y = (pixel / width) | 0;
      const x = pixel - y * width;
      sum += probabilities[pixel];
      count++;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) {
          continue;
        }
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const next = ny * width + nx;
          if (nx >= 0 && nx < width && !visited[next] && probabilities[next] > rules.pixelThreshold) {
            visited[next] = 1;
            stack[top++] = next;
          }
        }
      }
    }
    const boxWidth = maxX - minX + 1;
    const boxHeight = maxY - minY + 1;
    if (Math.min(boxWidth, boxHeight) < rules.minSide || sum / count < rules.regionThreshold) {
      continue;
    }
    const grow = (boxWidth * boxHeight * rules.growRatio) / (2 * (boxWidth + boxHeight));
    const x = Math.max(0, minX - grow);
    const y = Math.max(0, minY - grow);
    boxes.push({
      x,
      y,
      width: Math.min(width, maxX + 1 + grow) - x,
      height: Math.min(height, maxY + 1 + grow) - y,
    });
  }
  return boxes;
}

/**
 * Orders boxes for reading: top to bottom by row, and inside a row from the starting side of the
 * script. Boxes share a row when their vertical centres are within half a line height.
 * O(n log n) for the sort.
 */
export function readingOrder<T extends { box: OcrBox }>(items: readonly T[], rightToLeft: boolean): T[] {
  const sorted = items.slice().sort((a, b) => a.box.y + a.box.height / 2 - (b.box.y + b.box.height / 2));
  const ordered: T[] = [];
  let row: T[] = [];
  let rowCentre = 0;
  const flush = () => {
    row.sort((a, b) => (rightToLeft ? b.box.x + b.box.width - (a.box.x + a.box.width) : a.box.x - b.box.x));
    ordered.push(...row);
    row = [];
  };
  for (const item of sorted) {
    const centre = item.box.y + item.box.height / 2;
    if (row.length && Math.abs(centre - rowCentre) > item.box.height / 2) {
      flush();
    }
    if (!row.length) {
      rowCentre = centre;
    }
    row.push(item);
  }
  flush();
  return ordered;
}
