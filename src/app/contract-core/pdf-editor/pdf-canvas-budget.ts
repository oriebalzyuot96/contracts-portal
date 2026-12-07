const BYTES_PER_PIXEL = 4;
const MEGABYTE = 1024 * 1024;

/**
 * WebKit on iOS caps the memory of all canvases of a page together (256 MB on older devices,
 * 384 MB on newer ones) and a single canvas at 16,777,216 pixels. Past the total, a new canvas
 * gets no context or stays blank, and nothing is thrown. The viewer works inside three quarters
 * of the smaller cap.
 */
export const APPLE_MOBILE_CANVAS_BYTES = 192 * MEGABYTE;
export const APPLE_MOBILE_MAX_CANVAS_PIXELS = 16_777_216;
/** Thumbnails, signature pads and field pictures are drawn per device pixel, so their share grows with the ratio squared. */
const OTHER_CANVAS_BYTES_PER_RATIO_SQUARED = 10 * MEGABYTE;
/** Pages kept drawn on each side of the ones in view on Apple mobile; pdf.js itself keeps ten page views. */
export const APPLE_MOBILE_KEEP_RADIUS = 2;
/** The pages in view at fit width plus the kept ones on both sides. */
export const APPLE_MOBILE_LIVE_PAGE_VIEWS = 2 + 2 * APPLE_MOBILE_KEEP_RADIUS;
/** A page that came out blank is drawn again with this share of its pixels. */
export const BLANK_PAGE_RETRY_PIXEL_SHARE = 0.5;

export interface AppleCanvasBudgetInput {
  /** The configured per-page ceiling. */
  basePixels: number;
  pageCount: number;
  devicePixelRatio: number;
}

/** The most pixels one page canvas may take on Apple mobile, so all the live page canvases fit WebKit's total. */
export function appleMobilePagePixels(input: AppleCanvasBudgetInput): number {
  const ratio = Math.max(1, input.devicePixelRatio || 1);
  const forPages = Math.max(
    0,
    APPLE_MOBILE_CANVAS_BYTES - OTHER_CANVAS_BYTES_PER_RATIO_SQUARED * ratio * ratio
  );
  const live = Math.max(1, Math.min(input.pageCount || 1, APPLE_MOBILE_LIVE_PAGE_VIEWS));
  const share = Math.floor(forPages / BYTES_PER_PIXEL / live);
  return Math.max(1, Math.min(input.basePixels, share, APPLE_MOBILE_MAX_CANVAS_PIXELS));
}

/** The drawn pages (0-based) further than `radius` from every page in view; none while no page is in view. */
export function farPages(
  drawn: readonly number[],
  visible: readonly number[],
  radius: number
): number[] {
  if (!visible.length) return [];
  const first = Math.min(...visible) - radius;
  const last = Math.max(...visible) + radius;
  return drawn.filter(page => page < first || page > last);
}

/** The memory the given canvases hold, in megabytes with one decimal. */
export function canvasMegabytes(canvases: Iterable<{ width: number; height: number }>): number {
  let pixels = 0;
  for (const canvas of canvases) pixels += canvas.width * canvas.height;
  return Math.round(((pixels * BYTES_PER_PIXEL) / MEGABYTE) * 10) / 10;
}

/** WebKit frees a canvas's memory only once it has no size; dropping the element is not enough. */
export function releaseCanvas(canvas: { width: number; height: number } | null | undefined): void {
  if (!canvas) return;
  canvas.width = 0;
  canvas.height = 0;
}
