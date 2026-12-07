import { OcrGrayImage } from '../models/ocr-gray-image.model';
import { shrinkGray } from './ocr-raster.util';
import { WORK_SIDE, MAX_DEGREES, COARSE_STEP, FINE_STEP } from '../constants/ocr-skew.constants';
import type { InkPoints } from '../models/ink-points.model';

/** Otsu's threshold: the grey level that best separates ink from paper. O(pixels + 256). */
export function inkThreshold(image: OcrGrayImage): number {
  const histogram = new Uint32Array(256);
  for (let i = 0; i < image.data.length; i++) {
    histogram[image.data[i]]++;
  }
  const total = image.data.length;
  let sumAll = 0;
  for (let level = 0; level < 256; level++) {
    sumAll += level * histogram[level];
  }
  let below = 0;
  let sumBelow = 0;
  let best = 0;
  let threshold = 127;
  for (let level = 0; level < 256; level++) {
    below += histogram[level];
    if (below === 0 || below === total) {
      continue;
    }
    sumBelow += level * histogram[level];
    const meanBelow = sumBelow / below;
    const meanAbove = (sumAll - sumBelow) / (total - below);
    const between = below * (total - below) * (meanBelow - meanAbove) ** 2;
    if (between > best) {
      best = between;
      threshold = level;
    }
  }
  return threshold;
}

function inkPoints(image: OcrGrayImage): InkPoints {
  const threshold = inkThreshold(image);
  const xs: number[] = [];
  const ys: number[] = [];
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (image.data[y * image.width + x] <= threshold) {
        xs.push(x - image.width / 2);
        ys.push(y - image.height / 2);
      }
    }
  }
  return { xs: Float32Array.from(xs), ys: Float32Array.from(ys), height: image.height };
}

/** How sharply ink piles into rows when the page is turned by `degrees`: level text scores highest. */
function rowSharpness(points: InkPoints, degrees: number): number {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const rows = new Uint32Array(points.height * 2);
  for (let i = 0; i < points.xs.length; i++) {
    const row = Math.round(-sin * points.xs[i] + cos * points.ys[i]) + points.height;
    if (row >= 0 && row < rows.length) {
      rows[row]++;
    }
  }
  let score = 0;
  for (let row = 1; row < rows.length; row++) {
    const step = rows[row] - rows[row - 1];
    score += step * step;
  }
  return score;
}

/**
 * Estimates how far the text is tilted, in degrees clockwise, within ±6°. Works on a small copy
 * of the page; cost is (ink pixels of the copy) × (about 45 trial angles).
 */
export function estimateSkew(page: OcrGrayImage): number {
  const factor = Math.max(1, Math.floor(Math.max(page.width, page.height) / WORK_SIDE));
  const points = inkPoints(shrinkGray(page, factor));
  if (points.xs.length < 200) {
    return 0;
  }
  const search = (from: number, to: number, step: number): number => {
    let bestAngle = 0;
    let bestScore = -1;
    for (let angle = from; angle <= to + 1e-9; angle += step) {
      const score = rowSharpness(points, angle);
      if (score > bestScore) {
        bestScore = score;
        bestAngle = angle;
      }
    }
    return bestAngle;
  };
  const coarse = search(-MAX_DEGREES, MAX_DEGREES, COARSE_STEP);
  const fine = search(coarse - COARSE_STEP, coarse + COARSE_STEP, FINE_STEP);
  return Math.round(fine * 10) / 10;
}
