/** A word the reader was unsure of, listed so a person can correct it before it is written. */
export interface OcrReviewItem {
  readonly id: string;
  readonly page: number;
  readonly line: number;
  readonly word: number;
  readonly text: string;
  readonly confidence: number;
  /** The word belongs to an account number (IBAN) that fails the check digit test. */
  readonly ibanCheck?: boolean;
}
