import type { PageLabelStyle } from '../enums/interactive-page-label-style.enum';

export interface PageLabelRange {
  /** First page (0-based) the range applies to. */
  startPage: number;
  style: PageLabelStyle;
  prefix?: string;
  /** The number of the range's first page. Default 1. */
  start?: number;
}

export interface PageLabelReadResult {
  ranges: PageLabelRange[];
  truncated: boolean;
}
