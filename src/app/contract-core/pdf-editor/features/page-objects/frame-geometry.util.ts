import { FrameHandle } from '../../enums/page-objects-frame-handle.enum';
import type { PageRect, ScreenBox } from '../../types/page-objects.types';
import { MIN_FRAME_POINTS } from '../../constants/page-objects.constants';

const MOVES_TOP = new Set([FrameHandle.Top, FrameHandle.TopStart, FrameHandle.TopEnd]);
const MOVES_BOTTOM = new Set([FrameHandle.Bottom, FrameHandle.BottomStart, FrameHandle.BottomEnd]);
const MOVES_START = new Set([FrameHandle.Start, FrameHandle.TopStart, FrameHandle.BottomStart]);
const MOVES_END = new Set([FrameHandle.End, FrameHandle.TopEnd, FrameHandle.BottomEnd]);

const clamp = (value: number, min: number, max: number): number =>
  Math.min(Math.max(value, min), Math.max(min, max));

/**
 * The frame after a drag of `dx`, `dy` points on `handle`, kept inside `within`. "Start" is the
 * page's left edge: the page itself does not mirror in a right-to-left screen.
 */
export function dragRect(
  rect: PageRect,
  handle: FrameHandle,
  dx: number,
  dy: number,
  within: PageRect,
  min = MIN_FRAME_POINTS
): PageRect {
  const right = within.x + within.width;
  const bottom = within.y + within.height;
  if (handle === FrameHandle.Move) {
    return {
      x: clamp(rect.x + dx, within.x, right - rect.width),
      y: clamp(rect.y + dy, within.y, bottom - rect.height),
      width: Math.min(rect.width, within.width),
      height: Math.min(rect.height, within.height),
    };
  }
  let x0 = rect.x;
  let y0 = rect.y;
  let x1 = rect.x + rect.width;
  let y1 = rect.y + rect.height;
  if (MOVES_START.has(handle)) x0 = clamp(x0 + dx, within.x, x1 - min);
  if (MOVES_END.has(handle)) x1 = clamp(x1 + dx, x0 + min, right);
  if (MOVES_TOP.has(handle)) y0 = clamp(y0 + dy, within.y, y1 - min);
  if (MOVES_BOTTOM.has(handle)) y1 = clamp(y1 + dy, y0 + min, bottom);
  return { x: x0, y: y0, width: x1 - x0, height: y1 - y0 };
}

/** The frame on screen, given the box the page is drawn in and the page's size in points. */
export function screenRect(
  rect: PageRect,
  box: ScreenBox,
  size: { width: number; height: number }
): ScreenBox {
  const kx = box.width / size.width;
  const ky = box.height / size.height;
  return {
    left: box.left + rect.x * kx,
    top: box.top + rect.y * ky,
    width: rect.width * kx,
    height: rect.height * ky,
  };
}

/** Whether two frames are the same to a hundredth of a point. */
export function sameRect(a: PageRect, b: PageRect): boolean {
  const near = (p: number, q: number) => Math.abs(p - q) < 0.01;
  return near(a.x, b.x) && near(a.y, b.y) && near(a.width, b.width) && near(a.height, b.height);
}

/** The arrow-key step for a frame: one point, ten with Shift. */
export function arrowStep(key: string, shift: boolean): { dx: number; dy: number } | null {
  const step = shift ? 10 : 1;
  switch (key) {
    case 'ArrowLeft':
      return { dx: -step, dy: 0 };
    case 'ArrowRight':
      return { dx: step, dy: 0 };
    case 'ArrowUp':
      return { dx: 0, dy: -step };
    case 'ArrowDown':
      return { dx: 0, dy: step };
    default:
      return null;
  }
}
