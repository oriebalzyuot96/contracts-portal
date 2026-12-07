import type { PdfRect } from './geometry-pdf-rect.model';
import type { ShapeStyle } from './objects-shape-style.model';

/**
 * A shape and the box (shown-page points from the top-left corner) it fills. The turn and the
 * opacity are the style's own, so there is one place that sets them.
 */
export interface VectorShape {
  readonly style: ShapeStyle;
  readonly rect: PdfRect;
}
