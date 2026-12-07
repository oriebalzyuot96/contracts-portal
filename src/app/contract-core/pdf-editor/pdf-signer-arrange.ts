import { FieldType } from '@contract-core/pdf-shared/enums/field-type.enum';
import { resizeRect, ResizeDir } from './pdf-layout';
import { overlaps } from './pdf-geometry';
import type { PdfRect } from './models/geometry-pdf-rect.model';
import type { PdfSize } from './models/geometry-pdf-size.model';

/** How far a press may travel, in screen pixels, and still count as a tap. */
export const DRAG_SLOP_MOUSE_PX = 6;
export const DRAG_SLOP_TOUCH_PX = 10;

/** Pictures of a hand or a seal: resizing never stretches them. */
export const RATIO_LOCKED_TYPES: ReadonlySet<string> = new Set<string>([
  FieldType.Signature,
  FieldType.Initials,
  FieldType.Stamp,
]);

const NUDGE: Readonly<Record<string, readonly [number, number]>> = {
  ArrowLeft: [-1, 0],
  ArrowRight: [1, 0],
  ArrowUp: [0, -1],
  ArrowDown: [0, 1],
};

export function dragSlop(pointerType: string): number {
  return pointerType === 'mouse' ? DRAG_SLOP_MOUSE_PX : DRAG_SLOP_TOUCH_PX;
}

/** Whether a press that travelled `dx`, `dy` screen pixels is a drag rather than a tap. */
export function isDrag(dx: number, dy: number, pointerType: string): boolean {
  return Math.hypot(dx, dy) > dragSlop(pointerType);
}

/** Screen pixels to page points at the current zoom. */
export function toPageDelta(dx: number, dy: number, zoom: number): { x: number; y: number } {
  const scale = zoom > 0 && Number.isFinite(zoom) ? zoom : 1;
  return { x: dx / scale, y: dy / scale };
}

/** Keeps the whole box on the page; a box larger than the page sits at its top left corner. */
export function clampRectToPage(rect: PdfRect, page: PdfSize | null): PdfRect {
  if (!page || !(page.width > 0) || !(page.height > 0)) return rect;
  const x = Math.max(0, Math.min(rect.x, page.width - rect.width));
  const y = Math.max(0, Math.min(rect.y, page.height - rect.height));
  return { ...rect, x, y };
}

/**
 * `next` unless it would cover a field `held` does not already cover; then the box already held.
 * A field that already sits on another (an older contract) can still be moved off it.
 */
export function stopAtOthers(
  next: PdfRect,
  held: PdfRect,
  others: readonly PdfRect[]
): PdfRect {
  return others.some(other => overlaps(next, other) && !overlaps(held, other)) ? held : next;
}

/** `start` moved by `dx`, `dy` page points, inside the page. */
export function moveWithinPage(
  start: PdfRect,
  dx: number,
  dy: number,
  page: PdfSize | null
): PdfRect {
  return clampRectToPage({ ...start, x: start.x + dx, y: start.y + dy }, page);
}

/** Whether a resize keeps the box's proportions: always for pictures, with Shift for the rest. */
export function keepsRatio(type: unknown, shiftKey: boolean): boolean {
  return RATIO_LOCKED_TYPES.has(String(type)) || shiftKey;
}

/**
 * `start` resized from the handle `dir` by `dx`, `dy` page points: never below `min` (or below its
 * own size when it already is smaller), never off the page. Proportions hold on corner handles.
 */
export function resizeWithinPage(
  start: PdfRect,
  dir: ResizeDir,
  dx: number,
  dy: number,
  min: PdfSize,
  page: PdfSize | null,
  keepRatio: boolean
): PdfRect {
  const floor = {
    width: Math.max(1, Math.min(min.width, start.width)),
    height: Math.max(1, Math.min(min.height, start.height)),
  };
  return resizeRect(start, dir, dx, dy, floor, page, keepRatio && dir.length === 2);
}

/** The box moved one point by an arrow key (ten with Shift), inside the page; null for other keys. */
export function nudgeRect(
  start: PdfRect,
  key: string,
  big: boolean,
  page: PdfSize | null
): PdfRect | null {
  const step = NUDGE[key];
  if (!step) return null;
  const size = big ? 10 : 1;
  return moveWithinPage(start, step[0] * size, step[1] * size, page);
}

export function sameRect(a: PdfRect, b: PdfRect): boolean {
  return a.x === b.x && a.y === b.y && a.width === b.width && a.height === b.height;
}

/** Points an Alt+Shift+Arrow press grows or shrinks a field by. */
export const KEY_RESIZE_STEP = 4;

/**
 * The box resized by an arrow key from its end corner (the start corner where the app reads right
 * to left): Right and Down grow it, Left and Up shrink it, mirrored in a right-to-left app. A box
 * that keeps its proportions grows and shrinks on both sides at once. Null for other keys.
 */
export function keyResizeRect(
  start: PdfRect,
  key: string,
  rtl: boolean,
  min: PdfSize,
  page: PdfSize | null,
  keepRatio: boolean
): PdfRect | null {
  const step = NUDGE[key];
  if (!step) return null;
  const dir = rtl ? ResizeDir.Sw : ResizeDir.Se;
  let dx = step[0] * KEY_RESIZE_STEP;
  let dy = step[1] * KEY_RESIZE_STEP;
  if (keepRatio) {
    const grow = step[1] !== 0 ? step[1] : rtl ? -step[0] : step[0];
    const along = grow * KEY_RESIZE_STEP;
    dx = rtl ? -along : along;
    dy = start.width > 0 ? (along * start.height) / start.width : along;
  }
  return resizeWithinPage(start, dir, dx, dy, min, page, keepRatio);
}

/**
 * `base` drawn `scale` times as large around its own centre, never larger than the page and never
 * off it; the proportions hold. A scale of one, or a page not measured yet, leaves `base` as is.
 */
export function scaleWithinPage(base: PdfRect, scale: number, page: PdfSize | null): PdfRect {
  if (!(scale > 0) || !Number.isFinite(scale) || scale === 1) return base;
  if (!(base.width > 0) || !(base.height > 0)) return base;
  const fit =
    page && page.width > 0 && page.height > 0
      ? Math.min(scale, page.width / base.width, page.height / base.height)
      : scale;
  const factor = scale > 1 ? Math.max(1, fit) : fit;
  const width = base.width * factor;
  const height = base.height * factor;
  return clampRectToPage(
    {
      x: base.x + (base.width - width) / 2,
      y: base.y + (base.height - height) / 2,
      width,
      height,
    },
    page
  );
}

/** The base box that `scaleWithinPage` draws as `shown`, given the factor it was drawn with. */
export function unscaledRect(shown: PdfRect, factor: number, page: PdfSize | null): PdfRect {
  if (!(factor > 0) || !Number.isFinite(factor) || factor === 1) return shown;
  const width = shown.width / factor;
  const height = shown.height / factor;
  return clampRectToPage(
    {
      x: shown.x + (shown.width - width) / 2,
      y: shown.y + (shown.height - height) / 2,
      width,
      height,
    },
    page
  );
}
