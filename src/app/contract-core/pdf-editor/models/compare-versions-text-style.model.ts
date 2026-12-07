import type { ReportColor } from '../types/compare-versions-compare-report.types';

export interface TextStyle {
  readonly size: number;
  readonly bold?: boolean;
  readonly color?: ReportColor;
  /** Space before the text, in points, on the side the text starts. */
  readonly indent?: number;
}
