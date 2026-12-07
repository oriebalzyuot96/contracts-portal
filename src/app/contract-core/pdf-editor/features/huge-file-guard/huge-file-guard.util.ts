import { FeaturePanel } from '../../enums/editor-port-feature-panel.enum';
import { HUGE_PAGE_COUNT, HUGE_BYTE_SIZE, HEAVY_PANELS } from '../../constants/huge-file-guard.constants';

/** Rough seconds per page a page-wide operation takes on an ordinary laptop. */
const SECONDS_PER_PAGE = 0.05;
export function isHugeDocument(pageCount: number, byteSize: number | null = null): boolean {
  return pageCount >= HUGE_PAGE_COUNT || (byteSize !== null && byteSize >= HUGE_BYTE_SIZE);
}

/** True when opening `panel` on this document must first be confirmed. */
export function needsHugeConfirmation(
  panel: FeaturePanel | null,
  pageCount: number,
  byteSize: number | null = null
): boolean {
  return panel !== null && HEAVY_PANELS.has(panel) && isHugeDocument(pageCount, byteSize);
}

/** A rounded-up estimate in whole seconds, never below one. */
export function estimateSeconds(pageCount: number): number {
  return Math.max(1, Math.ceil(pageCount * SECONDS_PER_PAGE));
}
