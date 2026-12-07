import type { PagePoint } from '../models/field-anchor-page-point.model';

/** Where a new field without a position should start, per page; null when the page is not in view. */
export type AnchorOf = (page: number) => PagePoint | null;
