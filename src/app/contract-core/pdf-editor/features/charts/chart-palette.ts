import { CHART_PALETTE } from '../../constants/charts-3.constants';
/** The colour of a series (or of a pie slice), going round when there are more than colours. */
export function seriesColour(index: number, palette: readonly string[] = CHART_PALETTE): string {
  const size = Math.max(1, palette.length);
  return palette[((Math.trunc(index) % size) + size) % size] ?? CHART_PALETTE[0];
}
