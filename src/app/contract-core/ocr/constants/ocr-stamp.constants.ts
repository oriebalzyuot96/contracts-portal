/** A stamp's box is about round: width over height between these. */
export const STAMP_ASPECT_MIN = 0.6;
export const STAMP_ASPECT_MAX = 1.7;

/** Channel spread at which an ink pixel counts as coloured, not black or grey. */
export const STAMP_SATURATION = 50;

/** Share of the ink that must be coloured. */
export const STAMP_COLOURED_SHARE = 0.6;

/** Share of the ink that must lie along the outline of the ellipse in the box. */
export const STAMP_RING_SHARE = 0.4;

/** Fewer ink pixels than this is noise, not a stamp. */
export const STAMP_MIN_INK = 200;

/** A stamp is mostly empty paper: more of the ellipse than this covered by ink is a solid shape. */
export const STAMP_MAX_FILL = 0.75;
