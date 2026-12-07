/** Smallest side, in pixels, of a blob that can be a dot; smaller ones are specks and are not counted at all. */
export const SCATTER_MIN_DOT = 3;

/** A scatter chart shows at least this many dots of one colour. */
export const SCATTER_MIN_DOTS = 5;

/** A dot is at most this share of the shorter side of the region. */
export const SCATTER_DOT_MAX_SHARE = 0.12;

/** A dot is about as wide as it is tall: its shorter side over its longer side is at least this. */
export const SCATTER_DOT_ASPECT = 0.6;

/** A dot fills at least this share of its box (a disc fills 0.79, a square all of it; letters and rings fill less). */
export const SCATTER_DOT_FILL = 0.65;

/** The dots of one series are about one size: each is within this ratio of the middle size, either way. */
export const SCATTER_SIZE_RATIO = 0.5;

/** At least this share of a colour's blobs must be dots; otherwise the colour is text or a drawing. */
export const SCATTER_DOT_SHARE = 0.7;

/** When more than this share of the dots stand on one line (level bottoms or level left edges) they are a legend, a bullet list or a dotted rule. */
export const SCATTER_ALIGNED_SHARE = 0.5;
