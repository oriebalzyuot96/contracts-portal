/** The picture is shrunk until its longest side is this many pixels for the orientation check. */
export const TURN_CHECK_SIDE = 640;

/** The sideways turn is chosen when it finds this many times as many wide lines as the upright one. */
export const TURN_GAIN = 1.5;

/** A line box counts as wide when it is at least this many times wider than tall. */
export const WIDE_LINE = 2;

/** How many of the widest lines are read to tell upright from upside-down. */
export const TURN_SAMPLE_LINES = 2;

/** A picture needs at least this many lines to be turned at all. */
export const TURN_MIN_LINES = 3;
