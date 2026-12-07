import type { Rect } from '../page';
import type { PageShape } from './content-page-shape.model';

export interface ClassifiedPath {
  readonly shapes: PageShape[];
  /** Boxes of the parts that are neither rectangles nor straight rules (curves, slanted lines). */
  readonly complex: Rect[];
}
