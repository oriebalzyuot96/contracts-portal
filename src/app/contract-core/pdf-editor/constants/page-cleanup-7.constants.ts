import { DEFAULT_TOLERANCE } from '@contract-core/pdf-library/constants/tools-3.constants';

/** Pages read per request to the PDF worker, so the progress moves and the page stays usable. */
export const BLANK_SCAN_CHUNK = 20;

export const BLANK_TOLERANCES: readonly number[] = [0, DEFAULT_TOLERANCE, 0.5, 2];
