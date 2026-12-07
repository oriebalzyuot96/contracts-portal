import { MAX_PAPER_SHARE, MIN_CORNER_SHIFT, MIN_PAPER_SHARE, PERSPECTIVE_SIDE } from '../constants/ocr-perspective.constants';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrQuad } from '../models/ocr-quad.model';
import { shrinkImage } from './ocr-turn.util';
import { toGray } from './ocr-raster.util';
import { inkThreshold } from './ocr-skew.util';

/**
 * Finds the corners of the paper in a photo taken at an angle: the paper is the bright side of an
 * Otsu split, and its corners are the pixels farthest along the four diagonals. Returns null when
 * no distinct page is found (paper fills the picture, or hardly shows) or the page is already
 * straight. Coordinates are in the full-size picture. One pass over a small copy.
 */
export function findPageQuad(image: OcrImage): OcrQuad | null {
  const small = shrinkImage(image, PERSPECTIVE_SIDE);
  const scale = image.width / small.width;
  const gray = toGray(small);
  const level = inkThreshold(gray);
  const { width, height, data } = gray;
  let paper = 0;
  let topLeft = { x: 0, y: 0, v: Infinity };
  let topRight = { x: 0, y: 0, v: -Infinity };
  let bottomRight = { x: 0, y: 0, v: -Infinity };
  let bottomLeft = { x: 0, y: 0, v: Infinity };
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[y * width + x] <= level) continue;
      paper++;
      const sum = x + y;
      const diff = x - y;
      if (sum < topLeft.v) topLeft = { x, y, v: sum };
      if (diff > topRight.v) topRight = { x, y, v: diff };
      if (sum > bottomRight.v) bottomRight = { x, y, v: sum };
      if (diff < bottomLeft.v) bottomLeft = { x, y, v: diff };
    }
  }
  const share = paper / (width * height);
  if (share < MIN_PAPER_SHARE || share > MAX_PAPER_SHARE) return null;
  const quad: OcrQuad = {
    topLeft: { x: topLeft.x * scale, y: topLeft.y * scale },
    topRight: { x: topRight.x * scale, y: topRight.y * scale },
    bottomRight: { x: bottomRight.x * scale, y: bottomRight.y * scale },
    bottomLeft: { x: bottomLeft.x * scale, y: bottomLeft.y * scale },
  };
  const shift = MIN_CORNER_SHIFT * Math.max(image.width, image.height);
  const corners = [
    [quad.topLeft, 0, 0],
    [quad.topRight, image.width, 0],
    [quad.bottomRight, image.width, image.height],
    [quad.bottomLeft, 0, image.height],
  ] as const;
  return corners.some(([point, x, y]) => Math.hypot(point.x - x, point.y - y) > shift) ? quad : null;
}
