import type { Rect } from '../page';
import type { PlannedElement } from '../types/accessibility-autotag.types';
import type { Leaf } from './accessibility-leaf.model';

export interface BlockElements {
  /** Top-level elements in reading order, with their boxes on the displayed page. */
  readonly elements: { element: PlannedElement; box: Rect }[];
  readonly leaves: Leaf[];
}
