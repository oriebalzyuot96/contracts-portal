/** A pixel is a series colour when its channels differ by at least this much (coloured), or is mid grey. */
export const MIN_SATURATION = 40;
export const GREY_LOW = 70;
export const GREY_HIGH = 210;

/** A colour class needs at least this share of the region's area. */
export const MIN_COLOUR_SHARE = 0.004;

/** Bars must be at least this many pixels on both sides and fill their box to this degree. */
export const MIN_BAR_SIDE = 6;
export const BAR_FILL = 0.9;

/** Edges that agree within this many pixels are on the same baseline. */
export const BASELINE_TOLERANCE = 4;

/** A pie fills at least this share of its circle; a hole in the middle marks a donut. */
export const PIE_FILL = 0.85;
export const PIE_ROUNDNESS = 0.12;
export const DONUT_HOLE = 0.12;

/** Axis labels are read from lines whose centre is this close (in line heights) to the plot. */
export const AXIS_REACH = 6;

/** Colour bins whose mean colours are closer than this (summed channel difference) are one series colour, so scanner noise does not split a bar. */
export const COLOUR_MERGE_DISTANCE = 96;
