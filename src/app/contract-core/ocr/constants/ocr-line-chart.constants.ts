/** A line spans at least this share of the region width. */
export const LINE_MIN_SPAN = 0.3;

/** A stroke fills at most this share of its box, unless it is as thin as a line can be. */
export const LINE_MAX_FILL = 0.5;

/** The thickest a flat stroke can be: this share of the region height, but never under the floor in pixels. */
export const LINE_THIN_SHARE = 0.03;
export const LINE_THIN_FLOOR = 4;

/** Fewer sample points than this is not a line chart. */
export const LINE_MIN_SAMPLES = 3;

/** Sample positions when there are no category labels to take them from. */
export const LINE_DEFAULT_STEPS = 6;

/** Columns on each side of a sample position that are averaged. */
export const LINE_SAMPLE_RADIUS = 1;

/** Category labels sit within this share of the plot height under it. */
export const LINE_LABEL_BAND = 0.5;

/** Labels whose centres differ by less than this many line heights are on one row. */
export const LINE_LABEL_ROW = 0.7;

/** Label centres may lie this share of the plot width beyond the line's ends. */
export const LINE_LABEL_MARGIN = 0.05;

/** Smallest blob side, in pixels, taken as part of a stroke. */
export const LINE_STROKE_SIDE = 2;
