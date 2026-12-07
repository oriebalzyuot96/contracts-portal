/** One slice of a pie as it is drawn: from one angle to another (radians, clockwise from the positive x axis, y pointing down) in its measured colour (0xRRGGBB). */
export interface OcrChartSlice {
  readonly from: number;
  readonly to: number;
  readonly colour: number;
}
