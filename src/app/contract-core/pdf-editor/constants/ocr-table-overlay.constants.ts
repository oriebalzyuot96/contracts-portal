/** Colour of the rebuilt table rules. */
export const TABLE_RULE_COLOUR = '#404040';

/** Thinnest and thickest rule a rebuilt table gets, in points. */
export const TABLE_RULE_MIN_WIDTH = 0.5;
export const TABLE_RULE_MAX_WIDTH = 2;

/** Rule thickness on the scan, in picture pixels, used when the scan gives no better figure. */
export const TABLE_RULE_PIXELS = 1.5;

/** The scanned table is covered this many points beyond its box, so no old rule shows. */
export const TABLE_COVER_MARGIN = 2;

/** Space kept between the rules of a cell and its words, in points. */
export const TABLE_CELL_PADDING = 2;

/** How much of the inner height of a cell the letters fill, and the smallest and largest size, in points. */
export const TABLE_TEXT_RATIO = 0.6;
export const TABLE_TEXT_MIN_SIZE = 5;
export const TABLE_TEXT_MAX_SIZE = 14;

/** Line spacing of a cell whose words wrap. */
export const TABLE_LINE_HEIGHT = 1.2;

export const TABLE_PAPER_COLOUR = { r: 1, g: 1, b: 1 } as const;
export const TABLE_TEXT_COLOUR = { r: 0, g: 0, b: 0 } as const;

/** Letters that fix the direction of a cell: Arabic script, or Latin. */
export const TABLE_ARABIC_LETTER = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;
export const TABLE_LATIN_LETTER = /[A-Za-z]/;

/** Degrees a horizontal line turns to become a vertical rule. */
export const TABLE_VERTICAL_TURN = 90;
