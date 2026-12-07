import type { PlannedElement } from '../types/accessibility-autotag.types';

/** Elements whose glyphs are tracked, to give each painted run to one of them. */
export interface Leaf {
  readonly element: PlannedElement;
  readonly glyphs: number[];
  /** Table cells stay even when they end up without content. */
  readonly cell: boolean;
  /** A list label, merged into its body when both share one operator. */
  readonly label?: { body: Leaf; text: string };
}
