import { environment } from '../../../../../environments/environment';
import { PDF_VIRTUAL_THUMBNAIL_PAGE_THRESHOLD } from '../../../shared/doc-scale.constants';
import { localFlagOverride } from './local-flag-override';
import { PDF_VIRTUAL_THUMBNAILS_STORAGE_KEY } from '../../constants/helper-2.constants';
import {
  virtualThumbnailRailForContext,
  type VirtualThumbnailContext,
} from './pdf-virtual-thumbnail-policy';

export type { VirtualThumbnailContext } from './pdf-virtual-thumbnail-policy';
export { virtualThumbnailRailForContext } from './pdf-virtual-thumbnail-policy';

/** @deprecated Use {@link PDF_VIRTUAL_THUMBNAIL_PAGE_THRESHOLD} from doc-scale.constants */
export const PDF_VIRTUAL_THUMBNAIL_APPROVAL_PAGE_THRESHOLD = PDF_VIRTUAL_THUMBNAIL_PAGE_THRESHOLD;

function envVirtualThumbnailsRequested(): boolean {
  if (typeof window === 'undefined') {
    return false;
  }
  const stored = localFlagOverride(PDF_VIRTUAL_THUMBNAILS_STORAGE_KEY);
  if (stored !== null) return stored;
  const deployed = (window as Window & { _env_?: { PDF_VIRTUAL_THUMBNAILS?: string } })._env_
    ?.PDF_VIRTUAL_THUMBNAILS;
  if (deployed === 'true' || deployed === 'false') {
    return deployed === 'true';
  }
  return environment.pdfEditor.useVirtualThumbnails;
}

let envResolved: boolean | undefined;

function virtualThumbnailsFromEnv(): boolean {
  envResolved ??= envVirtualThumbnailsRequested();
  return envResolved;
}

/**
 * True creates only the rows near the document rail's scroll position. False keeps a canvas
 * for every page. The env flag (or localStorage / deployed override) applies to all editors;
 * when that is off, approval virtualizes on small screens or large documents; every editor
 * virtualizes above {@link PDF_VIRTUAL_THUMBNAIL_PAGE_THRESHOLD} pages.
 */
export function useVirtualThumbnails(context?: VirtualThumbnailContext): boolean {
  if (virtualThumbnailsFromEnv()) return true;
  if (!context) return false;
  return virtualThumbnailRailForContext(context);
}