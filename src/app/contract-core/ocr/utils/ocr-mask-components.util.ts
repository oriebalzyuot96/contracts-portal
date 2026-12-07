import type { OcrBox } from '../models/ocr-box.model';
import type { OcrInkMask } from '../models/ocr-ink-mask.model';

/**
 * Boxes of the 8-connected blobs of a mask, found with an explicit stack in one pass: linear in
 * the pixels, no recursion, one Int32 per pixel of scratch space.
 */
export function maskComponents(mask: OcrInkMask, minSide = 1): OcrBox[] {
  const { width, height, data } = mask;
  const seen = new Uint8Array(width * height);
  const stack = new Int32Array(width * height);
  const boxes: OcrBox[] = [];
  for (let seed = 0; seed < data.length; seed++) {
    if (!data[seed] || seen[seed]) continue;
    let top = 0;
    stack[top++] = seed;
    seen[seed] = 1;
    let minX = width;
    let maxX = 0;
    let minY = height;
    let maxY = 0;
    while (top > 0) {
      const pixel = stack[--top];
      const y = (pixel / width) | 0;
      const x = pixel - y * width;
      if (x < minX) minX = x;
      if (x > maxX) maxX = x;
      if (y < minY) minY = y;
      if (y > maxY) maxY = y;
      for (let dy = -1; dy <= 1; dy++) {
        const ny = y + dy;
        if (ny < 0 || ny >= height) continue;
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx;
          const next = ny * width + nx;
          if (nx >= 0 && nx < width && data[next] && !seen[next]) {
            seen[next] = 1;
            stack[top++] = next;
          }
        }
      }
    }
    if (maxX - minX + 1 >= minSide && maxY - minY + 1 >= minSide) {
      boxes.push({ x: minX, y: minY, width: maxX - minX + 1, height: maxY - minY + 1 });
    }
  }
  return boxes;
}
