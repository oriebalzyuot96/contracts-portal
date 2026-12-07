import type { PdfRect } from './geometry-pdf-rect.model';
import type { ChartOverlay } from '../types/charts-chart.types';
import type { VectorShape } from './shape-vector-vector-shape.model';
import type { OverlayText } from '../types/text-replace.types';

/**
 * Edited text written onto a page: an optional patch hiding what was there (in the page's colour),
 * then the new text as an image. Rects are PDF points from the shown page's top-left corner.
 */
export interface PageOverlay {
  readonly page: number;
  readonly cover: (PdfRect & { readonly color: { r: number; g: number; b: number } }) | null;
  readonly image: { readonly rect: PdfRect; readonly png: Uint8Array } | null;
  /** A shape drawn as vector paths in place of `image`. */
  readonly vector?: VectorShape | null;
  /** A chart drawn as vector paths, its labels as text, in place of `image`. */
  readonly chart?: ChartOverlay | null;
  /** A web or mail link over this rect, or `page:N` for page N (1-based) of the same file. */
  readonly link?: { readonly rect: PdfRect; readonly url: string } | null;
  /** A sticky note written as a text annotation, so it stays a comment that can be answered. */
  readonly note?: {
    readonly rect: PdfRect;
    readonly text: string;
    readonly color: { r: number; g: number; b: number };
    readonly resolved?: boolean;
  } | null;
  /**
   * The page line this item replaces. Its text is removed from the page content before anything
   * is drawn; the cover is then drawn only where the text could not be removed, or where
   * pictures or shapes under it would otherwise show the old words' place.
   */
  readonly erase?: PdfRect | null;
  /** The item's words as real text: shown instead of `image` when it can be, else hidden under it. */
  readonly text?: OverlayText | null;
  /** The cells of a table drawn as `image`: their words as hidden text under it, in reading order. */
  readonly cells?: readonly OverlayText[] | null;
}
