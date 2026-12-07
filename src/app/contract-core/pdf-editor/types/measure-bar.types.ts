import type { MeasurePoint } from './measure.types';

/** One mark drawn over a page, in screen coordinates. */
export interface MeasureShape {
  readonly id: string;
  /** The measurement is still being drawn. */
  readonly draft: boolean;
  readonly area: boolean;
  readonly points: readonly MeasurePoint[];
  /** The points as an SVG `points` value. */
  readonly path: string;
  readonly rect: {
    readonly x: number;
    readonly y: number;
    readonly width: number;
    readonly height: number;
  } | null;
  readonly label: string | null;
  readonly labelAt: MeasurePoint;
}

/** A finished measurement as a line of the results list. */
export interface MeasureResultItem {
  readonly id: number;
  readonly key: string;
  readonly params: Readonly<Record<string, string | number>>;
}
