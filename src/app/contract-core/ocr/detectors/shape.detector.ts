import { FILLED_RATIO, FIT_SHARE, LINE_ASPECT, LINE_MAX_THICKNESS, MIN_SHAPE_SIDE, SIMPLIFY_RATIO } from '../constants/ocr-shape.constants';
import { OcrShapeKind } from '../enums/ocr-shape-kind.enum';
import type { OcrBox } from '../models/ocr-box.model';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrInkMask } from '../models/ocr-ink-mask.model';
import type { OcrLine } from '../models/ocr-line.model';
import type { OcrPoint } from '../models/ocr-point.model';
import type { OcrShape } from '../models/ocr-shape.model';
import type { OcrShapeDetector } from '../models/ocr-shape-detector.model';
import { traceContour } from '../utils/ocr-contour.util';
import { foregroundMask } from '../utils/ocr-foreground-mask.util';
import { maskComponents } from '../utils/ocr-mask-components.util';
import { boxEdgeShare, ellipseShare, isDiamond } from '../utils/ocr-shape-fit.util';
import { polygonArea, simplifyClosed } from '../utils/ocr-simplify.util';

const overlap = (a: OcrBox, b: OcrBox): number => {
  const w = Math.min(a.x + a.width, b.x + b.width) - Math.max(a.x, b.x);
  const h = Math.min(a.y + a.height, b.y + b.height) - Math.max(a.y, b.y);
  return w > 0 && h > 0 ? (w * h) / (a.width * a.height) : 0;
};

function firstPixel(mask: OcrInkMask, box: OcrBox): OcrPoint | null {
  for (let y = box.y; y < box.y + box.height; y++) {
    for (let x = box.x; x < box.x + box.width; x++) {
      if (mask.data[y * mask.width + x]) return { x, y };
    }
  }
  return null;
}

function meanColour(image: OcrImage, points: readonly OcrPoint[]): number {
  let r = 0;
  let g = 0;
  let b = 0;
  const step = Math.max(1, Math.floor(points.length / 400));
  let count = 0;
  for (let i = 0; i < points.length; i += step) {
    const p = (points[i].y * image.width + points[i].x) * 4;
    r += image.data[p];
    g += image.data[p + 1];
    b += image.data[p + 2];
    count++;
  }
  return (Math.round(r / count) << 16) | (Math.round(g / count) << 8) | Math.round(b / count);
}

/**
 * Finds drawn shapes by tracing the outline of every sizeable blob that is not a letter: the
 * outline is simplified with Douglas-Peucker and matched against rectangle, ellipse, triangle,
 * diamond and line models. Work is linear in the pixels plus the length of the outlines.
 */
export class ShapeDetector implements OcrShapeDetector {
  detect(image: OcrImage, lines: readonly OcrLine[]): OcrShape[] {
    const mask = foregroundMask(image);
    const shapes: OcrShape[] = [];
    for (const box of maskComponents(mask, 1)) {
      if (Math.max(box.width, box.height) < MIN_SHAPE_SIDE) continue;
      if (lines.some(line => overlap(box, line.box) > 0.5 && box.height <= line.box.height * 1.3)) continue;
      const shape = this.shapeOf(image, mask, box);
      if (shape) shapes.push(shape);
    }
    return shapes;
  }

  private shapeOf(image: OcrImage, mask: OcrInkMask, box: OcrBox): OcrShape | null {
    const start = firstPixel(mask, box);
    if (!start) return null;
    const contour = traceContour(mask, start);
    if (contour.length < 8) return null;
    const polygon = simplifyClosed(contour, Math.max(2, Math.max(box.width, box.height) * SIMPLIFY_RATIO));
    const stroke = meanColour(image, contour);
    const area = polygonArea(polygon);
    const thin = Math.min(box.width, box.height) <= LINE_MAX_THICKNESS || Math.max(box.width, box.height) / Math.min(box.width, box.height) >= LINE_ASPECT;
    if (thin || area / (box.width * box.height) < 0.04) return this.lineOf(mask, box, contour, stroke);
    let pixels = 0;
    for (let y = box.y; y < box.y + box.height; y++) {
      for (let x = box.x; x < box.x + box.width; x++) pixels += mask.data[y * mask.width + x];
    }
    const filled = pixels >= area * FILLED_RATIO;
    const strokeWidth = filled ? 0 : Math.max(1, pixels / contour.length);
    const make = (kind: OcrShapeKind, points: readonly OcrPoint[]): OcrShape => ({ kind, box, points, fill: filled ? stroke : null, stroke, strokeWidth });
    const corners = [
      { x: box.x, y: box.y },
      { x: box.x + box.width - 1, y: box.y },
      { x: box.x + box.width - 1, y: box.y + box.height - 1 },
      { x: box.x, y: box.y + box.height - 1 },
    ];
    if (isDiamond(polygon, box)) return make(OcrShapeKind.Diamond, polygon);
    if (polygon.length === 3) return make(OcrShapeKind.Triangle, polygon);
    const edges = boxEdgeShare(contour, box);
    if (polygon.length <= 5 && edges >= FIT_SHARE) return make(OcrShapeKind.Rectangle, corners);
    if (ellipseShare(contour, box) >= FIT_SHARE) return make(OcrShapeKind.Ellipse, corners);
    if (edges >= 0.7) return make(OcrShapeKind.RoundedRectangle, corners);
    return make(OcrShapeKind.Polyline, polygon);
  }

  private lineOf(mask: OcrInkMask, box: OcrBox, contour: readonly OcrPoint[], stroke: number): OcrShape {
    let a = contour[0];
    let b = contour[0];
    let best = -1;
    const step = Math.max(1, Math.floor(contour.length / 150));
    for (let i = 0; i < contour.length; i += step) {
      for (let j = i; j < contour.length; j += step) {
        const d = (contour[i].x - contour[j].x) ** 2 + (contour[i].y - contour[j].y) ** 2;
        if (d > best) {
          best = d;
          a = contour[i];
          b = contour[j];
        }
      }
    }
    let pixels = 0;
    const along = (p: OcrPoint) => ((p.x - a.x) * (b.x - a.x) + (p.y - a.y) * (b.y - a.y)) / Math.max(1, best);
    let nearA = 0;
    let nearB = 0;
    for (let y = box.y; y < box.y + box.height; y++) {
      for (let x = box.x; x < box.x + box.width; x++) {
        if (!mask.data[y * mask.width + x]) continue;
        pixels++;
        const t = along({ x, y });
        if (t < 0.2) nearA++;
        else if (t > 0.8) nearB++;
      }
    }
    const strokeWidth = Math.max(1, pixels / Math.sqrt(best));
    let from = a;
    let to = b;
    let arrow = false;
    if (nearB > nearA * 2.2 && nearB > 0) arrow = true;
    else if (nearA > nearB * 2.2 && nearA > 0) {
      arrow = true;
      from = b;
      to = a;
    }
    return { kind: arrow ? OcrShapeKind.Arrow : OcrShapeKind.Line, box, points: [from, to], fill: null, stroke, strokeWidth };
  }
}
