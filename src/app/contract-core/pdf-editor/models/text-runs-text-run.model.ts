import type { RunStyle } from '../types/text-runs-run-style.types';

/** A piece of a box's text with its own formatting; keys left out take the box's style. */
export interface TextRun {
  readonly text: string;
  readonly style?: Partial<RunStyle>;
}
