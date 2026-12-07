import type { FlowLayout } from './layout';
import { DocView } from './view-modes.enum';

export { DocView };

export const DOC_VIEWS: readonly DocView[] = [DocView.Print, DocView.Web, DocView.Draft];

/** Read mode: one screen at a time, turned with keys and swipes, or one long scroll. */
export interface Reading {
  paged: boolean;
  /** Pages turn right to left: the left arrow and a swipe to the right go forward. */
  rtl: boolean;
  /** Widest text column in layout pixels; READ_COLUMN when left out. */
  column?: number;
  /** Wider letters and words and taller lines. */
  spacing?: boolean;
}

/** Read mode's narrow and wide text columns, in layout pixels, beside READ_COLUMN. */
export const READ_COLUMN_NARROW = 480;
export const READ_COLUMN_WIDE = 960;

/** Height of a slice of a flowing surface outside read mode, in layout pixels (about a printed page). */
export const FLOW_SLICE = 1056;
/** Margin at the sides of the text in web layout and in read mode. */
export const WEB_PAD = 24;
/** Margin at the sides of the text in draft view. */
export const DRAFT_PAD = 16;
/** Widest text column read mode lays out, in layout pixels: about 75 characters of body text. */
export const READ_COLUMN = 720;
/** Narrowest text column read mode keeps before it makes the type smaller: about 35 characters, a phone's width. */
export const READ_MIN_COLUMN = 280;
/** Read mode shows the text a little larger than 100 %. */
export const READ_SCALE = 1.2;
/** Space the page area keeps around the pages (its padding and the scroll bar), in screen pixels. */
const AREA_INSET = 16;
/** Space above and below a read-mode screen, in screen pixels. */
export const READ_INSET = 72;

export interface Area {
  width: number;
  height: number;
}

/**
 * The flowing layout a view needs, or null for printed pages. Widths are layout pixels: the window
 * width divided by the zoom, so web layout reflows to the window at any zoom.
 */
export function flowFor(
  view: DocView,
  area: Area,
  scale: number,
  reading: Reading | null
): FlowLayout | null {
  if (reading) {
    const room = Math.max(0, area.width - 2 * AREA_INSET) / scale;
    return {
      width: Math.min((reading.column ?? READ_COLUMN) + 2 * WEB_PAD, Math.floor(room)),
      pad: WEB_PAD,
      height: reading.paged
        ? Math.max(200, Math.floor((area.height - READ_INSET) / scale))
        : FLOW_SLICE,
      trim: !reading.paged,
      spread: !!reading.spacing,
    };
  }
  if (view === DocView.Web)
    return {
      width: Math.floor(Math.max(0, area.width - AREA_INSET) / scale),
      pad: WEB_PAD,
      height: FLOW_SLICE,
      trim: true,
    };
  if (view === DocView.Draft)
    return { width: null, pad: DRAFT_PAD, height: FLOW_SLICE, trim: true };
  return null;
}

/**
 * Read mode's zoom: a little larger than 100 %. A narrow screen keeps the larger type and narrows
 * the column instead, shrinking the type only once the column would fall below READ_MIN_COLUMN.
 */
export function readScale(area: Area): number {
  const fit = Math.max(0, area.width - 2 * AREA_INSET) / (READ_MIN_COLUMN + 2 * WEB_PAD);
  return Math.max(0.5, Math.min(READ_SCALE, fit));
}

/**
 * Zoom at which `count` pages stand side by side in the area, as Word's Multiple Pages does, and
 * no higher than a whole page fits its height; never above 100 %.
 */
export function multiPageScale(area: Area, page: Area, count: number, gap: number): number {
  const byWidth = (area.width - AREA_INSET - gap * (count - 1)) / (count * page.width);
  const byHeight = (area.height - 2 * AREA_INSET) / page.height;
  return Math.max(0.1, Math.min(1, byWidth, byHeight));
}

/** Zoom at which a text area of this width fills the area across, as Word's Text Width does. */
export function textWidthScale(areaWidth: number, textWidth: number): number {
  return Math.max(0.1, Math.min(3, (areaWidth - 2 * AREA_INSET) / Math.max(1, textWidth)));
}

/** How many pages of this screen width fit across the area. */
export function pagesPerRow(areaWidth: number, pageWidth: number, gap: number): number {
  return Math.max(1, Math.floor((areaWidth - AREA_INSET + gap) / (pageWidth + gap)));
}

/** Split window: the share of the area the top pane takes, kept away from the edges. */
export function clampSplit(ratio: number): number {
  return Number.isFinite(ratio) ? Math.min(0.85, Math.max(0.15, ratio)) : 0.5;
}
