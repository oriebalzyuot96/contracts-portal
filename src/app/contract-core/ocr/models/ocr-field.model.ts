import type { OcrFieldKind } from '../enums/ocr-field-kind.enum';

/** One piece of data found in a read text: what it is, and the text as it was written. */
export interface OcrField {
  readonly kind: OcrFieldKind;
  readonly value: string;
  /** Where the value starts in the text, so the fields can be listed in reading order. */
  readonly at: number;
  /** False for an account number that fails its check: shown, but marked for review. */
  readonly valid: boolean;
}
