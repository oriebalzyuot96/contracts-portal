import { OcrTensor } from '../models/ocr-tensor.model';
import { floatTensor } from './ocr-tensor.util';
import { OcrBox } from '../models/ocr-box.model';
import { OcrImage } from '../models/ocr-image.model';
import type { OcrGrayImage } from '../models/ocr-gray-image.model';
import type { OcrNormalization } from '../models/ocr-normalization.model';

export function toGray(image: OcrImage): OcrGrayImage {
  const { width, height, data } = image;
  const gray = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < gray.length; i++, p += 4) {
    gray[i] = (data[p] * 77 + data[p + 1] * 150 + data[p + 2] * 29) >> 8;
  }
  return { width, height, data: gray };
}

/** Shrinks by a whole factor, averaging each block (cheap and alias-free). */
export function shrinkGray(image: OcrGrayImage, factor: number): OcrGrayImage {
  if (factor <= 1) {
    return image;
  }
  const width = Math.floor(image.width / factor);
  const height = Math.floor(image.height / factor);
  const out = new Uint8Array(width * height);
  const area = factor * factor;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      let sum = 0;
      for (let dy = 0; dy < factor; dy++) {
        const row = (y * factor + dy) * image.width + x * factor;
        for (let dx = 0; dx < factor; dx++) {
          sum += image.data[row + dx];
        }
      }
      out[y * width + x] = sum / area;
    }
  }
  return { width, height, data: out };
}

/**
 * Resamples a region of an RGBA image into a normalised network input of shape [1, 3, h, w].
 * Shrinking averages every source pixel under an output pixel; enlarging interpolates linearly.
 * Work is proportional to max(source region, output) pixels.
 */
export function regionToTensor(
  image: OcrImage,
  region: OcrBox,
  outWidth: number,
  outHeight: number,
  normalization: OcrNormalization
): OcrTensor {
  const tensor = floatTensor([1, 3, outHeight, outWidth]);
  const out = tensor.data as Float32Array;
  const plane = outWidth * outHeight;
  const scaleX = region.width / outWidth;
  const scaleY = region.height / outHeight;
  const { data, width, height } = image;
  const planes = normalization.blueFirst ? [2, 1, 0] : [0, 1, 2];
  const gain = normalization.deviation.map((deviation) => 1 / (255 * deviation));
  const shift = normalization.mean.map((mean, plane) => -mean / normalization.deviation[plane]);
  const clampX = (x: number) => (x < 0 ? 0 : x >= width ? width - 1 : x);
  const clampY = (y: number) => (y < 0 ? 0 : y >= height ? height - 1 : y);
  const averaging = scaleX > 1 || scaleY > 1;

  for (let oy = 0; oy < outHeight; oy++) {
    for (let ox = 0; ox < outWidth; ox++) {
      let red = 0;
      let green = 0;
      let blue = 0;
      if (averaging) {
        const x0 = Math.floor(region.x + ox * scaleX);
        const y0 = Math.floor(region.y + oy * scaleY);
        const x1 = Math.max(x0 + 1, Math.floor(region.x + (ox + 1) * scaleX));
        const y1 = Math.max(y0 + 1, Math.floor(region.y + (oy + 1) * scaleY));
        for (let y = y0; y < y1; y++) {
          const row = clampY(y) * width;
          for (let x = x0; x < x1; x++) {
            const p = (row + clampX(x)) * 4;
            red += data[p];
            green += data[p + 1];
            blue += data[p + 2];
          }
        }
        const count = (x1 - x0) * (y1 - y0);
        red /= count;
        green /= count;
        blue /= count;
      } else {
        const fx = region.x + (ox + 0.5) * scaleX - 0.5;
        const fy = region.y + (oy + 0.5) * scaleY - 0.5;
        const x0 = Math.floor(fx);
        const y0 = Math.floor(fy);
        const tx = fx - x0;
        const ty = fy - y0;
        const a = (clampY(y0) * width + clampX(x0)) * 4;
        const b = (clampY(y0) * width + clampX(x0 + 1)) * 4;
        const c = (clampY(y0 + 1) * width + clampX(x0)) * 4;
        const d = (clampY(y0 + 1) * width + clampX(x0 + 1)) * 4;
        const wa = (1 - tx) * (1 - ty);
        const wb = tx * (1 - ty);
        const wc = (1 - tx) * ty;
        const wd = tx * ty;
        red = data[a] * wa + data[b] * wb + data[c] * wc + data[d] * wd;
        green = data[a + 1] * wa + data[b + 1] * wb + data[c + 1] * wc + data[d + 1] * wd;
        blue = data[a + 2] * wa + data[b + 2] * wb + data[c + 2] * wc + data[d + 2] * wd;
      }
      const index = oy * outWidth + ox;
      const rgb = [red, green, blue];
      for (let channel = 0; channel < 3; channel++) {
        out[channel * plane + index] = rgb[planes[channel]] * gain[channel] + shift[channel];
      }
    }
  }
  return tensor;
}

/** Turns an RGBA image about its centre (degrees clockwise), filling uncovered corners with white. */
export function rotateImage(image: OcrImage, degrees: number): OcrImage {
  const { width, height, data } = image;
  const out = new Uint8ClampedArray(data.length).fill(255);
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const cx = (width - 1) / 2;
  const cy = (height - 1) / 2;
  for (let y = 0; y < height; y++) {
    const dy = y - cy;
    for (let x = 0; x < width; x++) {
      const dx = x - cx;
      const fx = cos * dx + sin * dy + cx;
      const fy = -sin * dx + cos * dy + cy;
      const x0 = Math.floor(fx);
      const y0 = Math.floor(fy);
      if (x0 < 0 || y0 < 0 || x0 >= width - 1 || y0 >= height - 1) {
        continue;
      }
      const tx = fx - x0;
      const ty = fy - y0;
      const a = (y0 * width + x0) * 4;
      const c = a + width * 4;
      const target = (y * width + x) * 4;
      for (let k = 0; k < 3; k++) {
        const top = data[a + k] + (data[a + 4 + k] - data[a + k]) * tx;
        const bottom = data[c + k] + (data[c + 4 + k] - data[c + k]) * tx;
        out[target + k] = top + (bottom - top) * ty;
      }
    }
  }
  return { width, height, data: out };
}

/** Maps a point of the levelled image back to the image as it was given. */
export function unrotatePoint(x: number, y: number, width: number, height: number, degrees: number): [number, number] {
  const angle = (degrees * Math.PI) / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const dx = x - (width - 1) / 2;
  const dy = y - (height - 1) / 2;
  return [cos * dx + sin * dy + (width - 1) / 2, -sin * dx + cos * dy + (height - 1) / 2];
}
