import type { OcrImage } from '../models/ocr-image.model';
import type { OcrInkMask } from '../models/ocr-ink-mask.model';
import { toGray } from './ocr-raster.util';
import { inkThreshold } from './ocr-skew.util';

/** Marks the dark pixels (Otsu level). Coloured rules count too: they are dark in grey. */
export function inkMask(image: OcrImage): OcrInkMask {
  const gray = toGray(image);
  const level = inkThreshold(gray);
  const data = new Uint8Array(gray.data.length);
  for (let i = 0; i < data.length; i++) data[i] = gray.data[i] <= level ? 1 : 0;
  return { width: gray.width, height: gray.height, data };
}
