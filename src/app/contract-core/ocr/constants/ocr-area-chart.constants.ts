/** Smallest side, in pixels, of a blob that can be the filled region of an area chart. */
export const AREA_MIN_SIDE = 20;

/** The filled region spans at least this share of the region width. */
export const AREA_MIN_SPAN = 0.3;

/** At least this share of the columns of the filled region must stand on its bottom edge. */
export const AREA_FLAT_SHARE = 0.9;

/** Breaks of up to this many pixels inside a column (a gridline, a speck) do not end the fill. */
export const AREA_HOLE = 2;

/** This share of the columns is left out at each end of the sorted top heights, so rounded corners do not count as a varying top. */
export const AREA_TRIM = 0.05;

/** The top edge must vary by at least this share of the height; a flat top is a rectangle. */
export const AREA_TOP_SPREAD = 0.05;
