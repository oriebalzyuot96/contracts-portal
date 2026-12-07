/** A doubtful word put right: its position in the review list and the right text. */
export interface OcrWordCorrection {
  readonly index: number;
  readonly value: string;
}
