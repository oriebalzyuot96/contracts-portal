import { OverflowCause } from '../enums/text-overflow-cause.enum';

export interface OverflowCheck {
  readonly overflows: boolean;
  readonly cause: OverflowCause | null;
  /** The lowest the text may reach: the page margin or the top of the box below. */
  readonly limit: number;
  /** How far the text reaches past the limit, in points. */
  readonly excess: number;
  /** The boxes below the text that its growth reaches into. */
  readonly blockers: readonly string[];
}
