/** One dot of a scatter chart: the centre of the mark in pixels and the colour class it belongs to. */
export interface OcrScatterPoint {
  /** Index of the colour class the dot belongs to. */
  readonly series: number;
  readonly colour: number;
  readonly x: number;
  readonly y: number;
}
