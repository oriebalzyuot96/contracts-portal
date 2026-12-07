import type { PdfRect } from './geometry-pdf-rect.model';

/** What an overflow action would change, and whether the result is clear of the page and the boxes. */
export interface OverflowPlan {
  readonly fits: boolean;
  readonly rect: PdfRect;
  readonly size: number;
  /** New tops for the boxes pushed down, by id. */
  readonly moves: ReadonlyMap<string, number>;
}
