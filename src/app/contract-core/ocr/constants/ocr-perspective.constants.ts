/** The paper must cover at least this share of the picture to be taken for a page. */
export const MIN_PAPER_SHARE = 0.25;

/** More than this share is the whole picture being paper: no desk to cut away, so nothing to straighten. */
export const MAX_PAPER_SHARE = 0.93;

/** The page's corners must be at least this many pixels off the picture's own corners (as a share of the longer side) to be worth straightening. */
export const MIN_CORNER_SHIFT = 0.02;

/** The picture is shrunk to this many pixels on its longest side to find the page. */
export const PERSPECTIVE_SIDE = 480;
