/** Pixels per PDF point that gives about 200 dpi, enough for body text without a huge page image. */
export const PAGE_SCALE = 200 / 72;

/** No side of a page picture goes past this many pixels, so a poster page cannot exhaust memory. */
export const PAGE_MAX_SIDE = 3600;
