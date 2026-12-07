import { OCR_CONNECTABLE_KINDS, OCR_CONNECTOR_MARGIN_PX, OCR_CONNECTOR_STROKE_FACTOR, OCR_LINK_KINDS } from '../constants/ocr-connector.constants';
import type { OcrConnector } from '../models/ocr-connector.model';
import type { OcrEdgeHit } from '../models/ocr-edge-hit.model';
import type { OcrPoint } from '../models/ocr-point.model';
import type { OcrShape } from '../models/ocr-shape.model';
import { nearestEdge } from './ocr-box-edge.util';

interface End {
  readonly shape: number | null;
  readonly point: OcrPoint;
}

function attach(shapes: readonly OcrShape[], end: OcrPoint, tolerance: number): End {
  let best: { index: number; hit: OcrEdgeHit } | null = null;
  shapes.forEach((shape, index) => {
    if (!OCR_CONNECTABLE_KINDS.has(shape.kind)) return;
    const hit = nearestEdge(shape.box, end);
    if (hit.distance <= tolerance && (!best || hit.distance < best.hit.distance)) best = { index, hit };
  });
  const found = best as { index: number; hit: OcrEdgeHit } | null;
  return found ? { shape: found.index, point: found.hit.point } : { shape: null, point: end };
}

/**
 * Links every line and arrow of `shapes` to the closed shape nearest each end, when that shape's
 * edge is within 1.5 stroke widths plus a margin. Lines without two points are skipped.
 * One pass over the lines, each checking every shape: O(lines * shapes).
 */
export function ocrConnectors(shapes: readonly OcrShape[]): OcrConnector[] {
  const connectors: OcrConnector[] = [];
  shapes.forEach((line, lineShape) => {
    if (!OCR_LINK_KINDS.has(line.kind) || line.points.length < 2) return;
    const tolerance = line.strokeWidth * OCR_CONNECTOR_STROKE_FACTOR + OCR_CONNECTOR_MARGIN_PX;
    const from = attach(shapes, line.points[0], tolerance);
    const to = attach(shapes, line.points[line.points.length - 1], tolerance);
    connectors.push({ lineShape, fromShape: from.shape, toShape: to.shape, from: from.point, to: to.point });
  });
  return connectors;
}
