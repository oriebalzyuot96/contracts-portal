/** A gap between two groups of lines must be at least this share of the page width to be a column gutter. */
export const GUTTER_RATIO = 0.04;

/** Each column must hold at least this share of the lines. */
export const MIN_COLUMN_SHARE = 0.25;

/** When at least this share of the lines of the smaller column sit on a row of the other column (and at least 3 do), the columns are a table read row by row, not two columns of text. */
export const ROW_MATCH_SHARE = 0.6;
export const ROW_MATCH_MIN = 3;

/** ...and only when the pieces are short (their mean width is under this share of the page): the lines of a typeset two-column page share a baseline grid too, but each is as wide as its column. */
export const TABLE_CELL_WIDTH_SHARE = 0.3;

/** Lines wider than this share of the page span the columns (titles, tables) and are not in one. */
export const SPANNING_RATIO = 0.6;

/** The two sides are columns only when at least this share of the lines of the smaller side overlap a line of the other side vertically; lines that alternate down the page (left-aligned, then right-aligned) are one column. */
export const SIDE_BY_SIDE_SHARE = 0.5;
