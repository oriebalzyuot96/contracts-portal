import { PdfPageBoxState } from './enums/page-box-state.enum';
import { PdfPagePreviewState } from './enums/page-preview-state.enum';
import { PdfViewerPlatform } from './enums/viewer-platform.enum';

const MEGABYTE = 1024 * 1024;
const FRAME_MS = 16;

/** Marks a page element that has a light picture of its page: see `PdfPagePreviewState`. */
export const PAGE_PREVIEW_ATTRIBUTE = 'data-page-preview';
/** Carries the light picture's address to the page element's `::before`. */
export const PAGE_PREVIEW_PROPERTY = '--pdf-page-preview';
/** Tells what a page element's box shows: see `PdfPageBoxState`. */
export const PAGE_STATE_ATTRIBUTE = 'data-page-state';
/** A page with nothing to show waits this long for its canvas before the loader mark appears. */
export const PAGE_LOADER_DELAY_MS = 120;
/** Marks a page element the viewer was told to draw before it came into view. */
export const DRAWN_AHEAD_ATTRIBUTE = 'data-drawn-ahead';

/** Marks a page element whose text layer is rendered: see `textNearPages`. */
export const TEXT_NEAR_ATTRIBUTE = 'data-text-near';
/** On the viewer element while every text layer must be rendered: a search is open. */
export const TEXT_ALL_ATTRIBUTE = 'data-text-all';
/** A page that came into view gets its text layer this long after the view last moved. */
export const TEXT_NEAR_DELAY_MS = 250;

/**
 * The pages whose text layer is rendered: the ones in view. A dense page adds over a thousand
 * text spans, and styling and laying them out the moment a page is drawn holds a phone for
 * hundreds of milliseconds per page; every other page keeps its text layer out of rendering.
 */
export function textNearPages(visible: readonly number[], pageCount: number): number[] {
  if (!visible.length || pageCount <= 0) return [];
  const first = Math.max(0, Math.min(...visible));
  const last = Math.min(pageCount - 1, Math.max(...visible));
  return Array.from({ length: last - first + 1 }, (_, index) => first + index);
}

/** A scroll is over once no scroll event came for this long. */
export const SCROLL_SETTLE_MS = 150;
/** Faster than this many view heights per second, a person is passing pages, not reading them. */
export const FAST_SCROLL_VIEWS_PER_SECOND = 1.5;
/** Drawn pages kept past the ten pdf.js keeps, whatever the memory allows. */
export const MAX_KEPT_PAGES = 40;

/** Which of the scroll speed-ups are on; all off leaves the viewer to pdf.js alone. */
export interface ScrollAheadTuning {
  previews: boolean;
  drawAhead: boolean;
  keepDrawn: boolean;
  /** In a fast scroll the pages in view are not drawn until the scroll settles; they show their preview. */
  holdInFling: boolean;
}

export const SCROLL_AHEAD_TUNING: ScrollAheadTuning = {
  previews: true,
  drawAhead: true,
  keepDrawn: true,
  holdInFling: true,
};

/** The first and last page in view, 0-based. */
export interface PageRange {
  first: number;
  last: number;
}

export function viewerPlatform(isAppleMobile: boolean, userAgent: string): PdfViewerPlatform {
  if (isAppleMobile) return PdfViewerPlatform.AppleMobile;
  return /Android/.test(userAgent) ? PdfViewerPlatform.Android : PdfViewerPlatform.Desktop;
}

/** How many pages lie between a page and the nearest page in view; 0 for a page in view. */
export function pagesAway(page: number, range: PageRange): number {
  if (page < range.first) return range.first - page;
  return page > range.last ? page - range.last : 0;
}

/** Pixels per second of a scroll step; a step after a rest counts as one frame long. */
export function scrollSpeed(deltaPixels: number, elapsedMs: number): number {
  const elapsed = elapsedMs > SCROLL_SETTLE_MS ? FRAME_MS : Math.max(FRAME_MS, elapsedMs);
  return (Math.abs(deltaPixels) / elapsed) * 1000;
}

export function isFastScroll(
  pixelsPerSecond: number,
  sinceLastMoveMs: number,
  viewHeight: number
): boolean {
  if (sinceLastMoveMs >= SCROLL_SETTLE_MS || viewHeight <= 0) return false;
  return pixelsPerSecond > viewHeight * FAST_SCROLL_VIEWS_PER_SECOND;
}

/** Pages drawn before they come into view, in and against the scroll direction. */
export interface DrawAheadReach {
  ahead: number;
  behind: number;
}

/**
 * Apple mobile draws no page ahead: every drawn page is a live canvas inside WebKit's total
 * canvas memory, which the pages kept around the view already fill.
 */
export function drawAheadReach(platform: PdfViewerPlatform): DrawAheadReach {
  if (platform === PdfViewerPlatform.Desktop) return { ahead: 3, behind: 1 };
  if (platform === PdfViewerPlatform.Android) return { ahead: 2, behind: 1 };
  return { ahead: 0, behind: 0 };
}

/** The pages (0-based) to draw ahead, in drawing order: the ones ahead nearest first, then the ones behind. */
export function drawAheadPages(
  range: PageRange,
  pageCount: number,
  isForward: boolean,
  reach: DrawAheadReach
): number[] {
  const step = isForward ? 1 : -1;
  const front = isForward ? range.last : range.first;
  const back = isForward ? range.first : range.last;
  const pages: number[] = [];
  for (let i = 1; i <= reach.ahead; i++) pages.push(front + i * step);
  for (let i = 1; i <= reach.behind; i++) pages.push(back - i * step);
  return pages.filter(page => page >= 0 && page < pageCount);
}

/**
 * The memory all drawn page canvases may take together before the kept ones are freed; 0 keeps
 * only what pdf.js keeps. `deviceMemoryGb` is `navigator.deviceMemory`, where the browser has it.
 */
export function drawnPagesBudgetBytes(
  platform: PdfViewerPlatform,
  deviceMemoryGb: number | undefined
): number {
  if (platform === PdfViewerPlatform.AppleMobile) return 0;
  if (platform === PdfViewerPlatform.Android) {
    return deviceMemoryGb !== undefined && deviceMemoryGb <= 2 ? 0 : 128 * MEGABYTE;
  }
  return (deviceMemoryGb !== undefined && deviceMemoryGb <= 4 ? 192 : 384) * MEGABYTE;
}

/** Whether one more page canvas of `pageBytes` fits beside the drawn ones. */
export function fitsDrawnBudget(
  drawnBytes: number,
  pageBytes: number,
  budgetBytes: number
): boolean {
  return drawnBytes + pageBytes <= budgetBytes;
}

export interface StoredPage {
  page: number;
  bytes: number;
}

/** The stored pages to give up, farthest from the view first, until the rest fits `capBytes` and `maxPages`. */
export function pagesOverCap(
  stored: readonly StoredPage[],
  range: PageRange,
  capBytes: number,
  maxPages = Number.POSITIVE_INFINITY
): number[] {
  let total = stored.reduce((sum, entry) => sum + entry.bytes, 0);
  let count = stored.length;
  const farthestFirst = [...stored].sort(
    (a, b) => pagesAway(b.page, range) - pagesAway(a.page, range) || b.page - a.page
  );
  const over: number[] = [];
  for (const entry of farthestFirst) {
    if (total <= capBytes && count <= maxPages) break;
    over.push(entry.page);
    total -= entry.bytes;
    count--;
  }
  return over;
}

/** How the light pictures of a document's pages are made and kept on a platform. */
export interface PreviewPlan {
  /** Width of a picture in pixels; the height follows the page. */
  width: number;
  /** The most all encoded pictures of a document take together. */
  capBytes: number;
  /** Pages on each side of the view whose elements carry their picture. */
  windowRadius: number;
}

export function previewPlan(platform: PdfViewerPlatform): PreviewPlan {
  if (platform === PdfViewerPlatform.AppleMobile) {
    return { width: 240, capBytes: 2 * MEGABYTE, windowRadius: 4 };
  }
  if (platform === PdfViewerPlatform.Android) {
    return { width: 300, capBytes: 4 * MEGABYTE, windowRadius: 6 };
  }
  return { width: 360, capBytes: 8 * MEGABYTE, windowRadius: 6 };
}

/** The pixel size of a page's light picture; never larger than its source. */
export function previewSize(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number
): { width: number; height: number } {
  if (sourceWidth <= 0 || sourceHeight <= 0) return { width: 0, height: 0 };
  const width = Math.max(1, Math.min(Math.round(targetWidth), Math.floor(sourceWidth)));
  return { width, height: Math.max(1, Math.round((width * sourceHeight) / sourceWidth)) };
}

/** The pages around the view whose elements carry their light picture. */
export function previewWindow(range: PageRange, pageCount: number, radius: number): PageRange {
  return {
    first: Math.max(0, range.first - radius),
    last: Math.min(pageCount - 1, range.last + radius),
  };
}

/**
 * The next page to make a light picture of: the nearest to the view that is not in `settled`,
 * the scroll direction first. Only pages nearer than `within` count, so a full store takes a
 * page only when it is nearer than the farthest one it holds. `withinAhead` lets the pages in
 * the scroll direction reach further: those are the ones a quick scroll passes next.
 */
export function nextPreviewPage(
  range: PageRange,
  pageCount: number,
  isForward: boolean,
  settled: ReadonlySet<number>,
  within = Number.POSITIVE_INFINITY,
  withinAhead = within
): number | null {
  const wanted = (page: number): boolean => page >= 0 && page < pageCount && !settled.has(page);
  if (within > 0) {
    for (let page = range.first; page <= range.last; page++) if (wanted(page)) return page;
  }
  const reach = Math.max(range.first, pageCount - 1 - range.last);
  for (let away = 1; away <= reach && away < Math.max(within, withinAhead); away++) {
    const ahead = isForward ? range.last + away : range.first - away;
    const behind = isForward ? range.first - away : range.last + away;
    if (away < withinAhead && wanted(ahead)) return ahead;
    if (away < within && wanted(behind)) return behind;
  }
  return null;
}

export interface PreviewStateInput {
  hasPreview: boolean;
  /** pdf.js finished the page's canvas. */
  isFinished: boolean;
  hasFailed: boolean;
  /** The page element is marked `Shown` now. */
  wasShown: boolean;
  /** A canvas of the page is on screen: an earlier drawing pdf.js keeps while it draws again. */
  hasDrawing: boolean;
}

/**
 * What a page element shows. A page that started drawing from nothing keeps its light picture
 * until the canvas is complete; a page drawn again over an earlier drawing keeps that drawing.
 */
export function previewState(input: PreviewStateInput): PdfPagePreviewState {
  if (!input.hasPreview) return PdfPagePreviewState.None;
  if (input.hasFailed) return PdfPagePreviewState.Shown;
  if (input.isFinished) return PdfPagePreviewState.Covered;
  return input.wasShown || !input.hasDrawing
    ? PdfPagePreviewState.Shown
    : PdfPagePreviewState.Covered;
}

export interface PageBoxStateInput {
  /** pdf.js finished the page's canvas. */
  isFinished: boolean;
  /** A canvas of the page is on screen. */
  hasDrawing: boolean;
  /** The light picture stands in for the page. */
  isPreviewShown: boolean;
  /** How long the page has been near the view with nothing to show. */
  elapsedMs: number;
}

/**
 * What a page's box shows. The loader mark is for a page with neither a canvas nor a light
 * picture, and only after a short wait, so a page drawn at once never flashes it.
 */
export function pageBoxState(input: PageBoxStateInput): PdfPageBoxState {
  if (input.isPreviewShown) return PdfPageBoxState.Preview;
  if (input.isFinished || input.hasDrawing) return PdfPageBoxState.Ready;
  return input.elapsedMs >= PAGE_LOADER_DELAY_MS
    ? PdfPageBoxState.Loading
    : PdfPageBoxState.Waiting;
}
