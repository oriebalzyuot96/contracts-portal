import { FOREGROUND_DISTANCE } from '../constants/ocr-shape.constants';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrInkMask } from '../models/ocr-ink-mask.model';

/** Marks every pixel that differs clearly from white paper, light fills and coloured ink included. */
export function foregroundMask(image: OcrImage): OcrInkMask {
  const { width, height, data } = image;
  const out = new Uint8Array(width * height);
  for (let i = 0, p = 0; i < out.length; i++, p += 4) {
    out[i] = 765 - data[p] - data[p + 1] - data[p + 2] >= FOREGROUND_DISTANCE ? 1 : 0;
  }
  return { width, height, data: out };
}
