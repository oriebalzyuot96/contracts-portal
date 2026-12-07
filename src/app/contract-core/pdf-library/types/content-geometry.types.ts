export interface Point {
  x: number;
  y: number;
}

/**
 * Four corners of a (possibly rotated) box, in order: the glyph's bottom-left, bottom-right,
 * top-right and top-left as the text runs (so p1→p2 is the baseline direction).
 */
export type Quad = readonly [Point, Point, Point, Point];
