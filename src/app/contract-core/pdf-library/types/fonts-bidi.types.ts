import type { BidiClass } from '../enums/fonts-bidi-class.enum';

export interface BidiParagraph {
  /** Resolved level of every code point (characters removed by X9 take their neighbour's level). */
  readonly levels: Uint8Array;
  /** Level of the first paragraph. */
  readonly paragraphLevel: number;
}

export interface BracketPair {
  /** Positions inside the isolating run sequence. */
  readonly open: number;
  readonly close: number;
}

export interface BracketOpener {
  /** The closing bracket that matches, canonicalized. */
  readonly close: number;
  readonly position: number;
}

export interface DirectionalStatus {
  readonly level: number;
  /** {@link BidiClass.L} or {@link BidiClass.R} for an override, null otherwise. */
  readonly override: BidiClass | null;
  readonly isolate: boolean;
}

export interface IsolatingRunSequence {
  /** Code point indices in logical order, X9-removed characters excluded. */
  readonly indices: readonly number[];
  readonly level: number;
  readonly sos: BidiClass;
  readonly eos: BidiClass;
}
