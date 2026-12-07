/**
 * Page geometry that needs no PDF objects: the shown page (rotation applied, origin at its
 * top-left, y growing down) and the page's own user space (origin at the lower-left of its box).
 */

export interface LayoutBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
