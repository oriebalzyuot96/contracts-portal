import type { MeasurePoint } from '../types/measure.types';

/** A line drawn to calibrate the scale, waiting for the length it stands for. */
export interface PendingScale {
  readonly page: number;
  readonly paperPoints: number;
  readonly points: readonly MeasurePoint[];
}
