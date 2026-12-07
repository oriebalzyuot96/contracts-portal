import type { ContentOp } from '../types/content-lexer.types';
import type { PlannedElement } from '../types/accessibility-autotag.types';

export interface RewrittenContent {
  readonly ops: ContentOp[];
  /** MCID of each wrapped run of an element (by atom index). */
  readonly mcids: Map<number, number>;
  /** The element of each MCID, in MCID order. */
  readonly owners: PlannedElement[];
}
