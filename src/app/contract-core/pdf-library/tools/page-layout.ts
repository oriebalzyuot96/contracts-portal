import type { LayoutBox } from '../models/tools-layout-box.model';
import type { ShownMargins } from '../models/tools-shown-margins.model';
import type { PageTurn } from '../types/tools-page-turn.types';
import type { ResizeFit } from '../types/tools-resize-fit.types';
import type { ResizeLayout } from '../models/tools-resize-layout.model';
export function pageTurn(angle: number): PageTurn {
  return ((((Math.round(angle / 90) * 90) % 360) + 360) % 360) as PageTurn;
}

/** Width and height of `box` as shown on a page turned by `angle`. */
export function shownBoxSize(box: LayoutBox, angle: number): { width: number; height: number } {
  return pageTurn(angle) % 180 === 90
    ? { width: box.height, height: box.width }
    : { width: box.width, height: box.height };
}

/**
 * A point of the shown page, as a point of user space in a box turned by `angle` (the inverse of
 * the view matrix).
 */
export function shownToUser(
  box: LayoutBox,
  angle: number,
  sx: number,
  sy: number
): { x: number; y: number } {
  switch (pageTurn(angle)) {
    case 90:
      return { x: box.x + sy, y: box.y + sx };
    case 180:
      return { x: box.x + box.width - sx, y: box.y + sy };
    case 270:
      return { x: box.x + box.width - sy, y: box.y + box.height - sx };
    default:
      return { x: box.x + sx, y: box.y + box.height - sy };
  }
}

/** The user-space box a rectangle of the shown page covers. */
export function shownRectToUserBox(
  box: LayoutBox,
  angle: number,
  rect: LayoutBox
): { x: number; y: number; width: number; height: number } {
  const a = shownToUser(box, angle, rect.x, rect.y);
  const b = shownToUser(box, angle, rect.x + rect.width, rect.y + rect.height);
  return {
    x: Math.min(a.x, b.x),
    y: Math.min(a.y, b.y),
    width: Math.abs(b.x - a.x),
    height: Math.abs(b.y - a.y),
  };
}

/** The part of a shown page that stays after cutting `margins` off its sides. */
export function croppedSize(
  shown: { width: number; height: number },
  margins: ShownMargins
): { width: number; height: number } {
  return {
    width: shown.width - margins.left - margins.right,
    height: shown.height - margins.top - margins.bottom,
  };
}

/** The new user-space box for a page cropped by `margins` as shown. */
export function cropUserBox(box: LayoutBox, angle: number, margins: ShownMargins): LayoutBox {
  const shown = shownBoxSize(box, angle);
  const kept = croppedSize(shown, margins);
  return shownRectToUserBox(box, angle, {
    x: margins.left,
    y: margins.top,
    width: kept.width,
    height: kept.height,
  });
}

/**
 * How content of a `source` sized page sits on a `target` sized one: scaled to fit (proportions
 * kept) or at its own size, either way centred. A kept size larger than the target is trimmed
 * around, and a smaller one gets room around it.
 */
export function resizeLayout(
  source: { width: number; height: number },
  target: { width: number; height: number },
  fit: ResizeFit
): ResizeLayout {
  const scale = fit === 'scale' ? Math.min(target.width / source.width, target.height / source.height) : 1;
  return {
    scale,
    dx: (target.width - source.width * scale) / 2,
    dy: (target.height - source.height * scale) / 2,
  };
}

/**
 * The content matrix [scale 0 0 scale e f] in user space that carries content of a page with
 * `box` turned by `angle` onto a new page whose box is `newBox`, laid out as `layout`.
 */
export function resizeMatrix(
  box: LayoutBox,
  newBox: LayoutBox,
  angle: number,
  layout: ResizeLayout
): [number, number, number, number, number, number] {
  const origin = shownToUser(box, angle, 0, 0);
  const moved = shownToUser(newBox, angle, layout.dx, layout.dy);
  return [
    layout.scale,
    0,
    0,
    layout.scale,
    moved.x - layout.scale * origin.x,
    moved.y - layout.scale * origin.y,
  ];
}
