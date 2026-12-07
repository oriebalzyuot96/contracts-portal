/**
 * Appearance content of check boxes, radio buttons and empty signature widgets. The marks are
 * vector paths, so no symbol font is needed.
 */
import { fillColorOp, strokeColorOp } from '../graphics';
import type { PdfColor } from '../types/graphics.types';
import { borderInset, f, frameOps } from './appearance-common';
import type { ButtonAppearanceOps, WidgetStyle } from '../types/form-builder-appearance.types';
import type { WidgetBox } from '../types/form-builder-geometry.types';

/** Control point distance of a quarter circle drawn with one Bezier curve. */
const KAPPA = 0.5522847498;

/** A circle as four Bezier curves, without a painting operator. */
export function circlePath(cx: number, cy: number, r: number): string[] {
  const k = r * KAPPA;
  return [
    `${f(cx + r)} ${f(cy)} m`,
    `${f(cx + r)} ${f(cy + k)} ${f(cx + k)} ${f(cy + r)} ${f(cx)} ${f(cy + r)} c`,
    `${f(cx - k)} ${f(cy + r)} ${f(cx - r)} ${f(cy + k)} ${f(cx - r)} ${f(cy)} c`,
    `${f(cx - r)} ${f(cy - k)} ${f(cx - k)} ${f(cy - r)} ${f(cx)} ${f(cy - r)} c`,
    `${f(cx + k)} ${f(cy - r)} ${f(cx + r)} ${f(cy - k)} ${f(cx + r)} ${f(cy)} c`,
  ];
}

/** Check box states: the frame, plus a stroked check mark when on. */
export function checkboxAppearanceOps(
  box: WidgetBox,
  style: WidgetStyle,
  color: PdfColor
): ButtonAppearanceOps {
  const frame = frameOps(box, style);
  const side = Math.max(0, Math.min(box.width, box.height) - 2 * borderInset(style));
  const x0 = (box.width - side) / 2;
  const y0 = (box.height - side) / 2;
  const at = (u: number, v: number) => `${f(x0 + u * side)} ${f(y0 + v * side)}`;
  const mark = [
    'q',
    strokeColorOp(color),
    `${f(Math.max(0.5, side * 0.12))} w`,
    '1 J',
    '1 j',
    `${at(0.2, 0.5)} m`,
    `${at(0.42, 0.26)} l`,
    `${at(0.8, 0.76)} l`,
    'S',
    'Q',
  ];
  return { on: [...frame, ...mark], off: frame };
}

/** Radio button states: a round frame, plus a filled dot when on. */
export function radioAppearanceOps(
  box: WidgetBox,
  style: WidgetStyle,
  color: PdfColor
): ButtonAppearanceOps {
  const cx = box.width / 2;
  const cy = box.height / 2;
  const bw = borderInset(style);
  const radius = Math.max(0, Math.min(box.width, box.height) / 2 - bw / 2);
  const frame: string[] = [];
  if (style.backgroundColor)
    frame.push(fillColorOp(style.backgroundColor), ...circlePath(cx, cy, radius), 'f');
  if (bw > 0 && style.borderColor)
    frame.push(strokeColorOp(style.borderColor), `${f(bw)} w`, ...circlePath(cx, cy, radius), 'S');
  const dot = ['q', fillColorOp(color), ...circlePath(cx, cy, radius * 0.5), 'f', 'Q'];
  return { on: [...frame, ...dot], off: frame };
}

/** An unsigned signature widget: the frame only. */
export function signatureAppearanceOps(box: WidgetBox, style: WidgetStyle): string[] {
  return frameOps(box, style);
}
