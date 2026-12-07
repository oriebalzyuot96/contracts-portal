import { PDF_VIRTUAL_THUMBNAIL_PAGE_THRESHOLD } from '../../../shared/doc-scale.constants';

export type VirtualThumbnailContext = {
  readonly approval: boolean;
  readonly smallScreen: boolean;
  readonly pageCount: number;
};

function approvalNeedsVirtualRail(context: VirtualThumbnailContext): boolean {
  return (
    context.approval &&
    (context.smallScreen || context.pageCount > PDF_VIRTUAL_THUMBNAIL_PAGE_THRESHOLD)
  );
}

function largeDocNeedsVirtualRail(context: VirtualThumbnailContext): boolean {
  return context.pageCount > PDF_VIRTUAL_THUMBNAIL_PAGE_THRESHOLD;
}

/** Whether the rail should virtualize from screen role and page count alone (no env overrides). */
export function virtualThumbnailRailForContext(context: VirtualThumbnailContext): boolean {
  return approvalNeedsVirtualRail(context) || largeDocNeedsVirtualRail(context);
}