import type { ReportColor } from '../types/compare-versions-compare-report.types';

/** The report's colours: it is a PDF of its own, so they cannot come from the app theme. */
export const REPORT_COLORS = {
  ink: { r: 0.12, g: 0.13, b: 0.16 },
  muted: { r: 0.4, g: 0.42, b: 0.47 },
  removed: { r: 0.72, g: 0.11, b: 0.11 },
  added: { r: 0.08, g: 0.5, b: 0.24 },
  rule: { r: 0.85, g: 0.86, b: 0.89 },
} as const satisfies Record<string, ReportColor>;

/** Changes written into the report at most; the rest are counted. */
export const REPORT_MAX_CHANGES = 1500;
