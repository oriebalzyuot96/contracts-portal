/** A segment narrower than this share of the line's text height is a speck or a lone mark, not a word. */
export const SEGMENT_MIN_WIDTH = 0.3;

/** A line is read word by word only up to this many words: a line cut into more pieces is read as a whole. */
export const SEGMENT_MAX_COUNT = 10;

/** A segment read word by word is taken only at or above this confidence. */
export const SEGMENT_MIN_CONFIDENCE = 0.7;
