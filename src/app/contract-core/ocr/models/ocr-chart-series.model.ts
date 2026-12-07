export interface OcrChartSeries {
  /** The series colour as 0xRRGGBB, which is how a legend swatch is matched to it. */
  readonly colour: number;
  readonly name: string;
  /** One value per category (a slice share, in percent, for a pie). */
  readonly values: readonly number[];
}
