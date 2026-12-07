import type { Point } from './content-geometry.types';

export interface LineBuild {
  angle: number;
  v: number;
  size: number;
  glyphs: number[];
}

/** A baseline direction and its normal. */
export interface Frame {
  readonly dir: Point;
  readonly normal: Point;
}
