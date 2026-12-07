export interface OcrRegionRules {
  /** Probability above which a pixel counts as text. */
  readonly pixelThreshold: number;
  /** Mean probability a region needs to be kept. */
  readonly regionThreshold: number;
  /** How far a region grows back out, as a ratio of area / perimeter. */
  readonly growRatio: number;
  readonly minSide: number;
}
