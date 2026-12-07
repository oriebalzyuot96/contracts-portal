import type { Rect } from '../page';

/** A painted rectangle or ruled line of a page, in view space (top-left origin, y down). */
export interface PageShape {
  readonly box: Rect;
  /** Fill colour as `RRGGBB`, or null when the shape is only stroked. */
  readonly fill: string | null;
  /** Outline colour as `RRGGBB`, or null when the shape is only filled. */
  readonly stroke: string | null;
  /** Outline width in points. */
  readonly strokeWidth: number;
  /** A ruled line: the box has no width or no height and the line is drawn along it. */
  readonly line: boolean;
  /**
   * The operators of the page's own content that paint the shape, first and last (inclusive), for
   * `stripPageText` to leave it out. One path can paint several shapes, which then share a range.
   * Absent for a shape painted inside a form.
   */
  readonly range?: readonly [number, number];
}
