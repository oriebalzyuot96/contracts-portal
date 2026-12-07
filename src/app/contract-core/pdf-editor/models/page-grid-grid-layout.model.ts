import type { GridMetrics } from './page-grid-grid-metrics.model';

export interface GridLayout extends GridMetrics {
  readonly count: number;
  readonly columns: number;
  readonly rows: number;
  readonly totalHeight: number;
}
