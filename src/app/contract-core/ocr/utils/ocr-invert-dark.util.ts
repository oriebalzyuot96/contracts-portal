import {
  DARK_BAND_INK_SHARE,
  DARK_BAND_MEAN,
  DARK_BAND_ROWS,
  DARK_PAGE_INK_SHARE,
  DARK_PAGE_MARGIN_MEAN,
  DARK_PAGE_MARGIN_RATIO,
  DARK_PAGE_MEAN,
  DARK_PAGE_MEAN_CAP,
} from '../constants/ocr-illumination.constants';
import type { OcrImage } from '../models/ocr-image.model';
import { toGray } from './ocr-raster.util';
import { inkThreshold } from './ocr-skew.util';

/** Mean brightness of a sample of the pixels (0 to 255). */
function meanBrightness(image: OcrImage): number {
  const pixels = image.width * image.height;
  const step = Math.max(1, Math.floor(pixels / 40_000));
  let sum = 0;
  let count = 0;
  for (let i = 0; i < pixels; i += step) {
    const p = i * 4;
    sum += (image.data[p] + image.data[p + 1] + image.data[p + 2]) / 3;
    count++;
  }
  return count === 0 ? 255 : sum / count;
}

/** Mean brightness along the page border (mostly paper or background, not a single line of text). */
function marginBrightness(image: OcrImage): number {
  const band = Math.max(2, Math.round(Math.min(image.width, image.height) * DARK_PAGE_MARGIN_RATIO));
  let sum = 0;
  let count = 0;
  const add = (x: number, y: number): void => {
    if (x < 0 || y < 0 || x >= image.width || y >= image.height) return;
    const p = (y * image.width + x) * 4;
    sum += (image.data[p] + image.data[p + 1] + image.data[p + 2]) / 3;
    count++;
  };
  for (let y = 0; y < image.height; y++) {
    for (let x = 0; x < image.width; x++) {
      if (x < band || x >= image.width - band || y < band || y >= image.height - band) add(x, y);
    }
  }
  return count === 0 ? 255 : sum / count;
}

/** Share of grey pixels at or below the ink/paper split — high on light text over a dark ground. */
function darkInkShare(image: OcrImage): number {
  const gray = toGray(image);
  const level = inkThreshold(gray);
  let dark = 0;
  for (const value of gray.data) if (value <= level) dark++;
  return gray.data.length === 0 ? 0 : dark / gray.data.length;
}

function invertPixels(source: ArrayLike<number>, target: Uint8ClampedArray): void {
  for (let p = 0; p < target.length; p += 4) {
    target[p] = 255 - source[p];
    target[p + 1] = 255 - source[p + 1];
    target[p + 2] = 255 - source[p + 2];
    target[p + 3] = source[p + 3];
  }
}

function invertWhole(image: OcrImage): OcrImage {
  const data = new Uint8ClampedArray(image.data.length);
  invertPixels(image.data, data);
  return { width: image.width, height: image.height, data };
}

/** Whether the page should be turned into dark text on light paper before line detection. */
export function shouldInvertDarkPage(image: OcrImage): boolean {
  const mean = meanBrightness(image);
  if (mean < DARK_PAGE_MEAN) return true;
  if (marginBrightness(image) < DARK_PAGE_MARGIN_MEAN) return true;
  return mean < DARK_PAGE_MEAN_CAP && darkInkShare(image) >= DARK_PAGE_INK_SHARE;
}

/**
 * On a mixed page (white contract + dark header/footer band), invert only the dark horizontal
 * strips so light text there becomes readable without flipping the light body.
 */
export function invertDarkBands(image: OcrImage): OcrImage {
  const { width, height, data } = image;
  if (width < 8 || height < DARK_BAND_ROWS) return image;
  const rows = Math.min(DARK_BAND_ROWS, height);
  const bandH = Math.max(1, Math.floor(height / rows));
  let out: Uint8ClampedArray | null = null;

  for (let band = 0; band < rows; band++) {
    const y0 = band * bandH;
    const y1 = band === rows - 1 ? height : Math.min(height, y0 + bandH);
    if (y1 <= y0) continue;

    let sum = 0;
    let count = 0;
    const gray = new Uint8Array((y1 - y0) * width);
    for (let y = y0; y < y1; y++) {
      for (let x = 0; x < width; x++) {
        const p = (y * width + x) * 4;
        const g = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
        gray[(y - y0) * width + x] = g;
        sum += g;
        count++;
      }
    }
    const mean = count === 0 ? 255 : sum / count;
    if (mean >= DARK_BAND_MEAN) continue;

    const level = inkThreshold({ width, height: y1 - y0, data: gray });
    let dark = 0;
    for (const value of gray) if (value <= level) dark++;
    if (dark / gray.length < DARK_BAND_INK_SHARE) continue;

    out ??= new Uint8ClampedArray(data);
    for (let y = y0; y < y1; y++) {
      for (let x = 0; x < width; x++) {
        const p = (y * width + x) * 4;
        out[p] = 255 - data[p];
        out[p + 1] = 255 - data[p + 1];
        out[p + 2] = 255 - data[p + 2];
        out[p + 3] = data[p + 3];
      }
    }
  }

  return out ? { width, height, data: out } : image;
}

/**
 * Light text on a dark page (or dark band) is turned into dark text on a light page, which is what
 * the reader knows. Grey scans, dark borders, and mixed pages with dark strips are included.
 */
export function invertIfDark(image: OcrImage): OcrImage {
  if (shouldInvertDarkPage(image)) return invertWhole(image);
  return invertDarkBands(image);
}
