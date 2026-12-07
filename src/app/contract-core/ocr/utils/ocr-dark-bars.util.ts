import { BAR_FILL, BASELINE_TOLERANCE, GREY_LOW, MIN_SATURATION } from '../constants/ocr-chart.constants';
import { DARK_BAR_GLYPHS, DARK_BAR_MIN_SIDE } from '../constants/ocr-dark-bar.constants';
import type { OcrBarMark } from '../models/ocr-bar-mark.model';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrInkMask } from '../models/ocr-ink-mask.model';
import type { OcrLine } from '../models/ocr-line.model';
import { medianGlyphHeight } from './ocr-glyph-size.util';
import { maskComponents } from './ocr-mask-components.util';
import { filledShare } from './ocr-mask-fill.util';

/**
 * The smallest side a dark rectangle needs to be taken for a bar: a multiple of the letter height
 * when there is text (the middle line height when the lines carry no words), a fixed size
 * otherwise. O(n log n) in the words.
 */
export function darkBarSide(lines: readonly OcrLine[]): number {
  let glyph = medianGlyphHeight(lines);
  if (glyph === 0 && lines.length) {
    const heights = lines.map(line => line.box.height).sort((a, b) => a - b);
    glyph = heights[heights.length >> 1];
  }
  return Math.max(DARK_BAR_MIN_SIDE, Math.ceil(glyph * DARK_BAR_GLYPHS));
}

/** The pixels of the region that are too dark to be a series colour (black and dark grey ink). */
function darkMask(image: OcrImage, region: OcrBox): OcrInkMask {
  const data = new Uint8Array(image.width * image.height);
  const x0 = Math.max(0, region.x);
  const x1 = Math.min(image.width, region.x + region.width);
  const y1 = Math.min(image.height, region.y + region.height);
  for (let y = Math.max(0, region.y); y < y1; y++) {
    for (let x = x0; x < x1; x++) {
      const p = (y * image.width + x) * 4;
      const r = image.data[p];
      const g = image.data[p + 1];
      const b = image.data[p + 2];
      if (Math.max(r, g, b) - Math.min(r, g, b) < MIN_SATURATION && (r + g + b) / 3 < GREY_LOW) data[y * image.width + x] = 1;
    }
  }
  return { width: image.width, height: image.height, data };
}

/**
 * Keeps the pixels that lie both in a horizontal and in a vertical run of at least `side` pixels:
 * the inside of solid blocks. Ruling lines, axes and letter strokes are thinner one way and vanish,
 * so a bar standing on an axis comes loose from it.
 */
function solidBlocks(mask: OcrInkMask, side: number): OcrInkMask {
  const { width, height, data } = mask;
  const rows = new Uint8Array(data.length);
  for (let y = 0; y < height; y++) {
    const row = y * width;
    let start = -1;
    for (let x = 0; x <= width; x++) {
      const on = x < width && data[row + x] === 1;
      if (on && start < 0) start = x;
      if (!on && start >= 0) {
        if (x - start >= side) rows.fill(1, row + start, row + x);
        start = -1;
      }
    }
  }
  const out = new Uint8Array(data.length);
  for (let x = 0; x < width; x++) {
    let start = -1;
    for (let y = 0; y <= height; y++) {
      const on = y < height && data[y * width + x] === 1;
      if (on && start < 0) start = y;
      if (!on && start >= 0) {
        if (y - start >= side) for (let k = start; k < y; k++) out[k * width + x] = rows[k * width + x];
        start = -1;
      }
    }
  }
  return { width, height, data: out };
}

/** The boxes whose bottom is level with the bottom of at least one other box. O(n log n). */
function onSharedBaseline(boxes: readonly OcrBox[]): OcrBox[] {
  const bottom = (box: OcrBox) => box.y + box.height;
  const sorted = boxes.slice().sort((a, b) => bottom(a) - bottom(b));
  return sorted.filter((box, index) => {
    const before = sorted[index - 1];
    const after = sorted[index + 1];
    return (before !== undefined && bottom(box) - bottom(before) <= BASELINE_TOLERANCE) || (after !== undefined && bottom(after) - bottom(box) <= BASELINE_TOLERANCE);
  });
}

function meanColour(image: OcrImage, mask: OcrInkMask, boxes: readonly OcrBox[]): number {
  let r = 0;
  let g = 0;
  let b = 0;
  let count = 0;
  for (const box of boxes) {
    for (let y = box.y; y < box.y + box.height; y++) {
      for (let x = box.x; x < box.x + box.width; x++) {
        if (!mask.data[y * mask.width + x]) continue;
        const p = (y * image.width + x) * 4;
        r += image.data[p];
        g += image.data[p + 1];
        b += image.data[p + 2];
        count++;
      }
    }
  }
  return count ? (Math.round(r / count) << 16) | (Math.round(g / count) << 8) | Math.round(b / count) : 0;
}

/**
 * Bars drawn in black or dark grey, which are not a series colour: solid dark rectangles at least
 * `side` pixels on both sides that stand on one baseline with at least one more of them. They come
 * back as one series in their measured colour. Text, axes and ruling lines are thinner than `side`
 * in one direction and are never bars. A few passes over the region's pixels plus a sort of the
 * rectangles: linear in the pixels, O(n log n) in the rectangles.
 */
export function darkBarMarks(image: OcrImage, region: OcrBox, side: number): OcrBarMark[] {
  const solid = solidBlocks(darkMask(image, region), side);
  const boxes = onSharedBaseline(maskComponents(solid, side).filter(box => filledShare(solid, box) >= BAR_FILL));
  if (!boxes.length) return [];
  const colour = meanColour(image, solid, boxes);
  return boxes.map(box => ({ box, colour, series: 0 }));
}
