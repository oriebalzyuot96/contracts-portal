import type { PDFDocumentProxy } from 'pdfjs-dist';

export interface ThumbJob {
  document: PDFDocumentProxy;
  canvasId: string;
  attachment: number | undefined;
  pageIndex: number;
}

export type ThumbImage = ImageBitmap | HTMLCanvasElement;

/** The viewer's finished drawing of a page and the page's size in PDF points, when it has one. */
export type RenderedPageLookup = (
  document: PDFDocumentProxy,
  pageIndex: number
) => { canvas: HTMLCanvasElement; width: number; height: number } | null;

/** Draws onto a thumbnail at `scale` pixels per PDF point; (0, 0) is the page's top-left corner. */
export type ThumbDraw = (context: CanvasRenderingContext2D, scale: number) => void;

/** Loads a picture once and shares it; null when it cannot be loaded. */
export type ThumbImageLoader = (src: string) => Promise<HTMLImageElement | null>;

/** Something the screen shows over a page (a field, an edit not yet saved into the file). */
export interface ThumbOverlay {
  /** Changes whenever what this overlay draws changes; a thumbnail whose overlays keep their keys is not painted again. */
  readonly key: string;
  /** Gets everything the drawing needs, then returns a synchronous draw; null when there is nothing to draw. */
  prepare(load: ThumbImageLoader): Promise<ThumbDraw | null>;
}

/** What the screen shows over a page of the document (attachment index, or undefined for the main one). */
export type OverlayLookup = (
  attachment: number | undefined,
  pageIndex: number
) => readonly ThumbOverlay[];
