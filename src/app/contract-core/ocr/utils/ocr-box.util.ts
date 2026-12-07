import type { OcrBox } from '../models/ocr-box.model';

/** Share of `inner`'s area that lies inside `outer`. */
export function insideShare(inner: OcrBox, outer: OcrBox): number {
  const w = Math.min(inner.x + inner.width, outer.x + outer.width) - Math.max(inner.x, outer.x);
  const h = Math.min(inner.y + inner.height, outer.y + outer.height) - Math.max(inner.y, outer.y);
  return w > 0 && h > 0 && inner.width * inner.height > 0 ? (w * h) / (inner.width * inner.height) : 0;
}

export function grow(box: OcrBox, by: number): OcrBox {
  return { x: box.x - by, y: box.y - by, width: box.width + 2 * by, height: box.height + 2 * by };
}

export function union(boxes: readonly OcrBox[]): OcrBox {
  const x0 = Math.min(...boxes.map(b => b.x));
  const y0 = Math.min(...boxes.map(b => b.y));
  const x1 = Math.max(...boxes.map(b => b.x + b.width));
  const y1 = Math.max(...boxes.map(b => b.y + b.height));
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}
