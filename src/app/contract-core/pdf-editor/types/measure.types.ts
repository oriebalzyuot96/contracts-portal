import type { MeasureMode } from '../enums/measure-mode.enum';
import type { MeasureUnit } from '../enums/measure-unit.enum';

/** A spot on a page, in points from the shown page's top-left corner. */
export interface MeasurePoint {
  readonly x: number;
  readonly y: number;
}

/** A finished measurement on one page. */
export interface Measurement {
  readonly id: number;
  readonly mode: MeasureMode;
  readonly page: number;
  readonly points: readonly MeasurePoint[];
}

/**
 * A drawn length and what it stands for: a drawing where 1 cm on paper is 1 m has a ratio of 100.
 * Lengths on paper are multiplied by the ratio, areas by its square.
 */
export interface MeasureScale {
  readonly ratio: number;
}

/** A measurement worked out in a unit, for the readout. */
export interface MeasureReading {
  readonly mode: MeasureMode;
  readonly unit: MeasureUnit;
  /** The length (distance or path) in the unit; null for an area. */
  readonly length: number | null;
  /** For an area: the two sides in the unit. */
  readonly sides: readonly [number, number] | null;
  /** The area in square units; null for a length. */
  readonly area: number | null;
}
