import { R_NS } from './xml';

/** The DrawingML chart namespace (c:), kept apart so callers can recognise charts without the writer. */
export const CHART_NS = 'http://schemas.openxmlformats.org/drawingml/2006/chart';

export function isChartRun(run: Element): boolean {
  return run.getElementsByTagNameNS(CHART_NS, 'chart').length > 0;
}

/** The relationship of the chart part a drawing run shows (c:chart r:id), or null when it shows none. */
export function chartRelOf(run: Element): string | null {
  return run.getElementsByTagNameNS(CHART_NS, 'chart')[0]?.getAttributeNS(R_NS, 'id') || null;
}
