/** Ink farther from the line's own band than this share of the band's height belongs to a neighbour (the line above or below, a frame) and is cut off. */
export const BAND_JOIN_GAP = 0.35;

/** The trimmed box keeps this share of the band height as a margin above and below: the reader reads a snug line best (a looser crop read the test page worse). */
export const BAND_PAD = 0;

/** The margin is never less than this many pixels. */
export const BAND_MIN_PAD = 2;

/** A column of ink at the edge of a line this tall (share of the band) and at most this wide (share of the band's height) is a frame or a rule, not a letter. */
export const FRAME_COLUMN_HEIGHT = 0.9;
export const FRAME_COLUMN_WIDTH = 0.12;

/** The ink-tight line keeps this share of the band's height as a margin to the left and right. */
export const INK_SIDE_PAD = 0.12;
