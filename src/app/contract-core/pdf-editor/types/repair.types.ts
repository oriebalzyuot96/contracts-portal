import type { RepairFailure } from '../enums/repair-failure.enum';
import type { RepairKind } from '../enums/repair-kind.enum';
import type { RepairOutcome } from '../enums/repair-outcome.enum';

/** What the loader says about a file it opened, as the repair notice needs it. */
export interface RepairEvidence {
  /** The loader's own repair messages (English, for developers). */
  readonly messages: readonly string[];
  /** Bytes before the `%PDF-` header; 0 for a well-formed file. */
  readonly headerOffset: number;
  /** Whether the file ends with its end-of-file marker. */
  readonly hasEndMarker: boolean;
}

/** One repair, in words a person can read. */
export interface RepairItem {
  readonly kind: RepairKind;
  /** Translation key of the sentence; takes `count`. */
  readonly messageKey: string;
  /** How many times it happened (parts found again, for instance). */
  readonly count: number;
}

export interface RepairReport {
  readonly outcome: RepairOutcome;
  readonly items: readonly RepairItem[];
  /** Set when the outcome is `Unrepairable`. */
  readonly failure: RepairFailure | null;
}

/** The part of an opened document the repair report is read from. */
export interface RepairedDocument {
  readonly repairs: readonly string[];
  readonly loadReport: { readonly headerOffset: number } | null;
}
