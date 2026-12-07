import { FIT_TOLERANCE } from '../constants/ocr-shape.constants';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrPoint } from '../models/ocr-point.model';

/** Share of contour points that lie on the edges of the box (within a tolerance of its shorter side). */
export function boxEdgeShare(contour: readonly OcrPoint[], box: OcrBox, tolerance = FIT_TOLERANCE): number {
  const slack = Math.max(2, Math.min(box.width, box.height) * tolerance);
  let near = 0;
  for (const p of contour) {
    const dx = Math.min(Math.abs(p.x - box.x), Math.abs(p.x - (box.x + box.width - 1)));
    const dy = Math.min(Math.abs(p.y - box.y), Math.abs(p.y - (box.y + box.height - 1)));
    if (dx <= slack || dy <= slack) near++;
  }
  return contour.length === 0 ? 0 : near / contour.length;
}

/** Share of contour points that lie on the ellipse inscribed in the box. */
export function ellipseShare(contour: readonly OcrPoint[], box: OcrBox, tolerance = FIT_TOLERANCE): number {
  const a = box.width / 2;
  const b = box.height / 2;
  const cx = box.x + a - 0.5;
  const cy = box.y + b - 0.5;
  const slack = Math.max(0.05, tolerance * 1.5);
  let near = 0;
  for (const p of contour) {
    const radius = Math.hypot((p.x - cx) / a, (p.y - cy) / b);
    if (Math.abs(radius - 1) <= slack) near++;
  }
  return contour.length === 0 ? 0 : near / contour.length;
}

/** A four-cornered polygon whose corners sit at the middles of the box sides is a diamond. */
export function isDiamond(polygon: readonly OcrPoint[], box: OcrBox): boolean {
  if (polygon.length !== 4) return false;
  const middles: OcrPoint[] = [
    { x: box.x + box.width / 2, y: box.y },
    { x: box.x + box.width - 1, y: box.y + box.height / 2 },
    { x: box.x + box.width / 2, y: box.y + box.height - 1 },
    { x: box.x, y: box.y + box.height / 2 },
  ];
  const slack = Math.max(box.width, box.height) * 0.12;
  return middles.every(m => polygon.some(p => Math.hypot(p.x - m.x, p.y - m.y) <= slack));
}
