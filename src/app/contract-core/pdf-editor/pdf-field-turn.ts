import { FieldTurnHandleSide } from './enums/field-turn-handle-side.enum';
import type { PdfRect } from './models/geometry-pdf-rect.model';
import type { Point } from './models/field-rotation-point.model';
import { normalizeRotation } from './pdf-field-rotation';
import { overlaps } from './pdf-geometry';
import { FIELD_GAP } from './constants/geometry.constants';

const HALF_TURN = 180;
const EIGHTH_TURN = 45;
const THREE_EIGHTHS_TURN = 135;
const SEARCH_STEPS = 12;

function radians(degrees: number): number {
  return (normalizeRotation(degrees) * Math.PI) / HALF_TURN;
}

function turn(point: Point, degrees: number): Point {
  const r = radians(degrees);
  const cos = Math.cos(r);
  const sin = Math.sin(r);
  return { x: point.x * cos - point.y * sin, y: point.x * sin + point.y * cos };
}

/** A pointer movement on the page, seen from inside a field turned `degrees` clockwise. */
export function localDelta(dx: number, dy: number, degrees: number): Point {
  return degrees ? turn({ x: dx, y: dy }, -degrees) : { x: dx, y: dy };
}

/**
 * Places a box resized in the field's own frame back on the page. `next` is the resize worked out
 * as if the field were upright from `start`; a field turns around its centre, so the centre moves
 * by the same shift turned with the field, which keeps the edge or corner opposite the grip still.
 */
export function turnedResize(start: PdfRect, next: PdfRect, degrees: number): PdfRect {
  if (!degrees) return next;
  const shift = turn(
    {
      x: next.x + next.width / 2 - (start.x + start.width / 2),
      y: next.y + next.height / 2 - (start.y + start.height / 2),
    },
    degrees
  );
  return {
    x: start.x + start.width / 2 + shift.x - next.width / 2,
    y: start.y + start.height / 2 + shift.y - next.height / 2,
    width: next.width,
    height: next.height,
  };
}

/** The upright box around a `width` x `height` box turned `degrees` around its centre. */
export function turnedBounds(
  width: number,
  height: number,
  degrees: number
): { width: number; height: number } {
  if (!degrees) return { width, height };
  const r = radians(degrees);
  const cos = Math.abs(Math.cos(r));
  const sin = Math.abs(Math.sin(r));
  return { width: width * cos + height * sin, height: width * sin + height * cos };
}

/**
 * The edge whose outside faces down the page once the field is turned, so the handle always hangs
 * below the field and never reaches the settings and delete row above it.
 */
export function turnHandleSide(degrees: number): FieldTurnHandleSide {
  const angle = normalizeRotation(degrees);
  if (Math.abs(angle) <= EIGHTH_TURN) return FieldTurnHandleSide.Bottom;
  if (Math.abs(angle) > THREE_EIGHTHS_TURN) return FieldTurnHandleSide.Top;
  return angle > 0 ? FieldTurnHandleSide.Right : FieldTurnHandleSide.Left;
}

/** The upright box around `rect` turned `degrees` around its centre, in page points. */
export function turnedBox(rect: PdfRect, degrees: number): PdfRect {
  const { width, height } = turnedBounds(rect.width, rect.height, degrees);
  return {
    x: rect.x + rect.width / 2 - width / 2,
    y: rect.y + rect.height / 2 - height / 2,
    width,
    height,
  };
}

/**
 * How far along a resize, from 0 (`rectAt(0)`) to 1, a turned field can grow before it comes
 * within a gap of `others`. Fields it already touches at the start do not stop it.
 */
export function turnedRoom(
  rectAt: (t: number) => PdfRect,
  degrees: number,
  others: readonly PdfRect[]
): number {
  const startBox = turnedBox(rectAt(0), degrees);
  const near = others.filter(other => !overlaps(startBox, other, FIELD_GAP));
  const clear = (t: number): boolean => {
    const box = turnedBox(rectAt(t), degrees);
    return near.every(other => !overlaps(box, other, FIELD_GAP));
  };
  if (clear(1)) return 1;
  let low = 0;
  let high = 1;
  for (let i = 0; i < SEARCH_STEPS; i++) {
    const mid = (low + high) / 2;
    if (clear(mid)) low = mid;
    else high = mid;
  }
  return low;
}

/** The box `t` of the way from `from` to `to`. */
export function towards(from: PdfRect, to: PdfRect, t: number): PdfRect {
  return {
    x: from.x + (to.x - from.x) * t,
    y: from.y + (to.y - from.y) * t,
    width: from.width + (to.width - from.width) * t,
    height: from.height + (to.height - from.height) * t,
  };
}
