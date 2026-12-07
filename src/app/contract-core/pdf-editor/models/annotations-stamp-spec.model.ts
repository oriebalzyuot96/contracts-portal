import { StampKind } from '../enums/stamp-kind.enum';

export interface StampSpec {
  readonly kind: StampKind;
  /** The big word, already translated. */
  readonly label: string;
  /** Lines under it: date, company, signer. */
  readonly lines: readonly string[];
  readonly color: string;
}
