export interface PaintColors {
  fill: string | null;
  stroke: string | null;
  width: number;
  /** Opacity of fills (the graphics state's /ca), 1 when opaque. */
  alpha: number;
}
