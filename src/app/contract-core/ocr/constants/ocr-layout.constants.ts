/** A coloured blob must be at least this many pixels on both sides to be tried as a chart. */
export const MIN_CHART_SIDE = 90;

/** A blob must be at least this large to be kept as a picture (logo, stamp, signature). */
export const MIN_IMAGE_SIDE = 40;

/** A line belongs to a region when this share of its area lies inside it. */
export const INSIDE_SHARE = 0.6;

/** Chart regions grow by this many line heights to take in their axis and legend text. */
export const CHART_MARGIN_LINES = 4;

/** Parts of a chart (bars) are joined when their bottoms are within this many pixels, their widths within this ratio, and the gap between them under this many widths. */
export const ALIGN_BOTTOM_TOLERANCE = 8;
export const ALIGN_WIDTH_RATIO = 0.5;
export const ALIGN_GAP_WIDTHS = 1.5;

/** Parts smaller than this on a side are not kept when looking for the parts of a chart (specks). */
export const CHART_PART_SIDE = 6;
