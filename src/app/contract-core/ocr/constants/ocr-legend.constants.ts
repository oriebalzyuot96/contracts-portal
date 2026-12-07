/** A legend swatch is a nearly square solid patch between these sizes, in letter heights. */
export const SWATCH_MIN = 0.4;
export const SWATCH_MAX = 1.6;

/** Its width over its height must be inside this range. */
export const SWATCH_ASPECT_MIN = 0.6;
export const SWATCH_ASPECT_MAX = 1.7;

/** A label belongs to a swatch when it starts within this many swatch widths beside it. */
export const LABEL_REACH = 10;

/** Without recognised words, a swatch can be at most this many pixels on a side. */
export const SWATCH_FALLBACK_MAX = 32;
