/**
 * The reader was trained on text of about 25 characters; on longer lines it can lose the tail of a
 * long word. A line whose width is more than this many times the height of its ink (about 22
 * characters) is read in pieces.
 */
export const LONG_LINE_RATIO = 12;

/** The width a piece aims at, in heights of the ink (about 18 characters). */
export const CHUNK_RATIO = 10;

/** A box narrower than this many box heights is never long, so its ink is not measured. The detector's box is taller than the text, never shorter. */
export const BOX_PRECHECK_RATIO = 4;

/** A cut is looked for between this share and this share of the aimed width from the piece start. */
export const CHUNK_WINDOW_MIN = 0.4;
export const CHUNK_WINDOW_MAX = 1.5;

/** A column is empty when its ink is below this share of the line height. */
export const EMPTY_COLUMN_INK = 0.04;

/** An empty stretch at least this wide, in heights of the ink, is a space between words; a narrower one is only the gap between letters. */
export const SPACE_GAP = 0.2;

/** ...and at least this many times the typical (median) gap between glyphs of the same line: spaces are the outliers. */
export const SPACE_GAP_RATIO = 1.8;

/** Between two digits, or two letters of one script, a cut is a space only when its gap is at least this many times the typical glyph gap. */
export const CLEAR_GAP_RATIO = 1.6;
