import { LineDirection } from '../enums/line-direction.enum';
import { ReadingRisk } from '../enums/reading-risk.enum';
import type { Base } from '../types/reading-order-base.types';

export interface ReadingLine {
  readonly index: number;
  readonly text: string;
  readonly direction: LineDirection;
  /** The direction the line reads in: its first letter's, or the one the PDF declared. */
  readonly base: Base;
  /** Why the line on screen may not read in the order it is stored; empty when it is safe. */
  readonly risks: readonly ReadingRisk[];
}
