import { STAMP_ASPECT_MAX, STAMP_ASPECT_MIN, STAMP_COLOURED_SHARE, STAMP_MAX_FILL, STAMP_MIN_INK, STAMP_RING_SHARE, STAMP_SATURATION } from '../constants/ocr-stamp.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrImage } from '../models/ocr-image.model';

/**
 * True when a picture region looks like a round or oval stamp: its box is close to round, most of
 * its ink is coloured (red, blue or violet, not black), and that ink lies along the outline of the
 * ellipse in the box (a ring) without filling it: a solid disc covers most of the ellipse. Samples every pixel of the box once.
 */
export function looksLikeStamp(image: OcrImage, box: OcrBox): boolean {
  const aspect = box.width / box.height;
  if (aspect < STAMP_ASPECT_MIN || aspect > STAMP_ASPECT_MAX) return false;
  const centreX = box.x + box.width / 2;
  const centreY = box.y + box.height / 2;
  const radiusX = box.width / 2;
  const radiusY = box.height / 2;
  let ink = 0;
  let coloured = 0;
  let onRing = 0;
  for (let y = Math.max(0, Math.floor(box.y)); y < Math.min(image.height, Math.ceil(box.y + box.height)); y++) {
    for (let x = Math.max(0, Math.floor(box.x)); x < Math.min(image.width, Math.ceil(box.x + box.width)); x++) {
      const p = (y * image.width + x) * 4;
      const r = image.data[p];
      const g = image.data[p + 1];
      const b = image.data[p + 2];
      if ((r + g + b) / 3 > 215) continue;
      ink++;
      if (Math.max(r, g, b) - Math.min(r, g, b) >= STAMP_SATURATION) coloured++;
      const distance = Math.hypot((x - centreX) / radiusX, (y - centreY) / radiusY);
      if (distance >= 0.7 && distance <= 1.05) onRing++;
    }
  }
  const filled = ink / (Math.PI * radiusX * radiusY);
  return ink >= STAMP_MIN_INK && filled <= STAMP_MAX_FILL && coloured / ink >= STAMP_COLOURED_SHARE && onRing / ink >= STAMP_RING_SHARE;
}
