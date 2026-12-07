/** The reading without diacritics replaces the first one only when it is at least this much surer. */
export const MARKS_REPLACE_MARGIN = 0.15;

/** A blob above or below the letters is a mark candidate only when it is at most this share of the text height tall... */
export const MARK_MAX_HEIGHT = 0.45;

/** ...and at most this share of the text height wide. */
export const MARK_MAX_WIDTH = 0.8;

/** Blobs with fewer pixels are specks and are left alone. */
export const MARK_MIN_PIXELS = 4;

/** A candidate that fills less than this share of its box is a stroke (fatha, kasra, shadda, damma), not a dot. */
export const MARK_MAX_FILL = 0.5;

/** A candidate at least this much wider than tall... */
export const MARK_SLANT_ASPECT = 1.4;

/** ...whose two halves sit at heights this share of its own height apart is a slanted stroke (fatha, kasra); two dots side by side sit level. */
export const MARK_SLANT_RISE = 0.25;

/** A candidate narrower than this share of its height is the small upright alif written above a letter. */
export const MARK_UPRIGHT_ASPECT = 0.45;

/** At least this many marks must be found for the line to be read again. */
export const MARKS_MIN_FOUND = 2;

/** The box of a line without its marks keeps this share of the remaining ink height as a margin above and below. */
export const MARK_BOX_PAD = 0.15;

/** The tip of a chevron (one half of « or ») lies in this share of its width at one side... */
export const CHEVRON_END_SHARE = 0.25;

/** ...and within this share of its height from its middle, while its open side reaches the top and bottom quarters. */
export const CHEVRON_TIP_SPREAD = 0.3;

/** Two chevrons pointing the same way are a quotation mark when their tops differ by at most this share of their height... */
export const CHEVRON_PAIR_LEVEL = 0.3;

/** ...and the space between them is at most this many chevron widths. */
export const CHEVRON_PAIR_GAP = 1.5;
