import type { Point } from './field-rotation-point.model';

export interface ImageBasis {
  /** The picture's bottom-left corner in shown-page points from the top-left. */
  origin: Point;
  /** The unit vector along the picture's bottom edge, to the right. */
  across: Point;
  /** The unit vector along the picture's left edge, upwards. */
  up: Point;
}
