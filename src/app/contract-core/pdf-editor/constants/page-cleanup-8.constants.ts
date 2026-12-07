import type { ShownMargins } from '../types/page-cleanup.types';
import type { CropSide } from '../types/page-cleanup-crop-side.types';

/** Up to this many pages are drawn and read for auto-crop; more are read from their content. */
export const AUTO_CROP_RENDER_LIMIT = 40;

/** Points kept around the content by auto-crop. */
export const AUTO_CROP_PADDING = 6;

export const NO_MARGINS: ShownMargins = { top: 0, right: 0, bottom: 0, left: 0 };

export const CROP_SIDES: readonly CropSide[] = ['top', 'right', 'bottom', 'left'];
