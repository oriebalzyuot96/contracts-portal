/** A rule must be at least this long, in pixels, to count as a table line. */
export const MIN_RULE_LENGTH = 24;

/** Rows or columns of rule pixels closer than this are one rule (a thick or double border). */
export const RULE_MERGE_GAP = 5;

/** A rule must span at least this share of its table to be an edge of the grid. */
export const RULE_SPAN_RATIO = 0.5;

/** A cell edge counts as drawn when this share of it is covered by rule pixels. */
export const EDGE_COVERAGE = 0.6;

/** Cells smaller than this (in either side) are noise. */
export const MIN_CELL_SIDE = 8;

/** Gaps between words wider than this many times the median letter width are column gaps. */
export const COLUMN_GAP_FACTOR = 2.5;

/** A text table needs at least this many rows with the same column gaps. */
export const MIN_TEXT_TABLE_ROWS = 3;

/** Dotted or dashed rules with gaps up to this many pixels count as continuous. */
export const DOTTED_RULE_GAP = 3;

/** A rule must be at least this many glyph heights long when the page's glyph height is known. */
export const RULE_GLYPH_FACTOR = 2.5;

/** The scaled rule length never goes above this many pixels. */
export const MAX_RULE_LENGTH = 160;

/** A word fully inside a cell wins; otherwise it goes to the cell it overlaps most, if at least this share of it. */
export const MIN_CELL_OVERLAP = 0.3;

/** A gap between two words is a column gap when it is wider than this many letter heights. */
export const GAP_HEIGHT_FACTOR = 1.2;

/** Two gaps match when they overlap by at least this share of the narrower one. */
export const GAP_MATCH_SHARE = 0.5;

/** Neighbouring lines further apart than this many letter heights (edge to edge) are not rows of one table. */
export const MAX_ROW_DISTANCE_FACTOR = 2;

/** A row is kept when this many neighbours above and below match it (a run of three rows scores 2 each). */
export const MIN_ROW_SCORE = 2;

/** A text table needs at least this many columns. */
export const MIN_TEXT_TABLE_COLUMNS = 2;

/** A candidate is dropped when a column has no gap in more than this share of its rows. */
export const MAX_MISSING_COLUMN_SHARE = 0.3;

/** Gap centres closer than this many letter heights are the same column separator. */
export const COLUMN_CLUSTER_FACTOR = 0.8;

/** A line this share of the page text width, with at most `PROSE_MAX_GAPS` gaps and many words per run, is a paragraph line. */
export const PROSE_WIDTH_SHARE = 0.9;

export const PROSE_MAX_GAPS = 1;

/** Words per run of words (gaps + 1) from which a long line reads as prose, not as a spanning header. */
export const PROSE_WORDS_PER_RUN = 3;

/** A cell is read again when its weakest word is below this confidence. */
export const CELL_REREAD_CONFIDENCE = 0.7;

/** A cell without text is read again when at least this share of its inner area is ink. */
export const CELL_INK_SHARE = 0.01;

/** Pixels cut from every side of a cell before looking for ink, so the rules are not counted. */
export const CELL_INK_INSET = 3;

/** How far from a rule's measured position, in pixels, its ink is looked for. */
export const RULE_STYLE_BAND = 3;
/** Most places sampled along one rule edge when measuring the rule's width and colour. */
export const RULE_STYLE_SAMPLES = 5;

/** Cell shading is sampled this many pixels inside the cell edges, so the rules are not counted. */
export const CELL_FILL_INSET = 4;
/** Samples per side of the grid used to find a cell's colour. */
export const CELL_FILL_SAMPLES = 8;
/** A cell needs at least this many ink-free samples to be judged. */
export const CELL_FILL_MIN_SAMPLES = 6;
/** A colour with every channel at or above this is paper, not shading. */
export const CELL_FILL_PAPER = 240;

/** Samples darker than this (mean channel) are text or rules, not cell background. */
export const CELL_FILL_DARK = 140;

/** Rules stacked for a table with horizontal rules only must be this far apart at most, in letter heights. */
export const SEMI_RULE_GAP_GLYPHS = 6;
/** At least this many rules make such a table (header, body and bottom rule). */
export const SEMI_RULE_MIN_RULES = 3;
/** Two rules belong to one table when they overlap by this share of the narrower one. */
export const SEMI_RULE_OVERLAP = 0.8;
