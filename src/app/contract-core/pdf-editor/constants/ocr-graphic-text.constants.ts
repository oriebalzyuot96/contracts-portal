/** A word shorter than this, read by the reader inside a chart, is a mark of the drawing (a wedge number, a tick), not text. */
export const GRAPHIC_MARK_MAX_LENGTH = 2;

/** A short word of a chart below this confidence is dropped even when it is a letter. */
export const GRAPHIC_MARK_CONFIDENCE = 0.6;

/** A word of letters with one digit stuck to its end ("Share3"): the digit is the next wedge's number. */
export const GLUED_DIGIT = /^(\p{L}{3,})[0-9]$/u;

/** Characters that carry no text: bullets and marks drawn by wedges and bars. */
export const MARK_ONLY = /^[^\p{L}\p{N}]+$/u;

/** Digits only (Latin or Arabic-Indic). */
export const DIGITS_ONLY = /^[0-9٠-٩۰-۹]+$/;

/** The numbers of a pie can sit just outside it: its area is widened by this many line heights when looking for them. */
export const WEDGE_REACH_LINES = 1.5;

/** Text this many line heights around a bar chart (data labels above, names below) is read in the chart's own order. */
export const CHART_TEXT_ZONE_LINES = 3;
