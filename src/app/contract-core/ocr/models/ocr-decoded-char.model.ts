export interface OcrDecodedChar {
  readonly char: string;
  readonly confidence: number;
  /** Fraction of the line width (0..1) where this character's frames start and end. */
  readonly from: number;
  readonly to: number;
}
