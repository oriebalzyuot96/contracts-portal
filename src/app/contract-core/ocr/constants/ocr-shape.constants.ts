/** Components smaller than this (either side) are letters or specks, not shapes. */
export const MIN_SHAPE_SIDE = 28;

/** A pixel counts as drawn when its colour is at least this far from white (sum of channel gaps). */
export const FOREGROUND_DISTANCE = 120;

/** Douglas-Peucker tolerance as a share of the shape's longest side. */
export const SIMPLIFY_RATIO = 0.04;

/** Share of boundary pixels that must sit on the model for a rectangle or ellipse to be accepted. */
export const FIT_SHARE = 0.9;

/** How far a boundary pixel may be from the model, as a share of the shorter side. */
export const FIT_TOLERANCE = 0.06;

/** A component whose shorter side is under this many pixels (or ratio of the longer) is a line. */
export const LINE_MAX_THICKNESS = 14;
export const LINE_ASPECT = 6;

/** Share of its area a component must cover for a filled shape. */
export const FILLED_RATIO = 0.7;
