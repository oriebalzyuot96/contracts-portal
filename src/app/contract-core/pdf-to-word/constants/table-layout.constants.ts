/** How far, in points, a cell's paragraph may run past the cell's trailing edge, so text that fills a cell exactly is not wrapped by a rounding difference. */
export const CELL_SLACK = 4;
/** A cell with one line of text may run past its trailing edge by this share of the line's width: a stand-in font is a little wider than the PDF's, and one line must not wrap into the row below. */
export const SINGLE_LINE_SLACK_SHARE = 0.1;
/** The most, in points, a one-line cell's text may run past the cell. */
export const MAX_SINGLE_LINE_SLACK = 24;
