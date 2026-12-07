/** The blur that estimates the paper brightness is this fraction of the longest side wide. */
export const ILLUMINATION_BLOCK_RATIO = 0.04;

/** And never narrower than this many pixels, so thick strokes are not mistaken for paper. */
export const ILLUMINATION_MIN_BLOCK = 15;

/** A page whose mean brightness is below this is taken for light text on a dark background and inverted. */
export const DARK_PAGE_MEAN = 110;

/** Dark borders on an otherwise mid-grey scan still count as a dark page when the margin mean is below this. */
export const DARK_PAGE_MARGIN_MEAN = 118;

/** When this much of the page is ink-dark and the overall mean is below DARK_PAGE_MEAN_CAP, the page is inverted. */
export const DARK_PAGE_INK_SHARE = 0.32;

/** Mean brightness cap used together with DARK_PAGE_INK_SHARE for grey dark scans. */
export const DARK_PAGE_MEAN_CAP = 150;

/** Border band used to sample margin brightness, as a fraction of the shorter side. */
export const DARK_PAGE_MARGIN_RATIO = 0.04;

/** Horizontal strips used to find dark bands on a mixed (half light, half dark) page. */
export const DARK_BAND_ROWS = 24;

/** A strip whose mean is below this is a candidate dark band. */
export const DARK_BAND_MEAN = 120;

/** Invert a dark band when at least this share of its pixels sit on the dark side of its Otsu level. */
export const DARK_BAND_INK_SHARE = 0.42;
