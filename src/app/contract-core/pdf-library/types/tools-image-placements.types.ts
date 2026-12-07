import type { Matrix } from './graphics.types';
import type { PdfRef } from '../objects';
import type { Rect } from '../page';

/** One `Do` of a picture in a page's own content stream. */
export interface ImagePlacement {
  /** The index of the `Do` operator in the page's parsed content; with `name`, what an edit names. */
  readonly opIndex: number;
  /** The picture's name in the page's XObject resources. */
  readonly name: string;
  /** The picture's object, when the resources name it by reference. */
  readonly ref: PdfRef | null;
  /** The matrix that maps the picture's unit square onto the page (PDF user space). */
  readonly ctm: Matrix;
  /** Its bounding box in PDF user space. */
  readonly bounds: Rect;
  /** Its bounding box on the page as shown: top-left origin, the page's turn and crop applied. */
  readonly shown: Rect;
  /** The picture's size in pixels. */
  readonly pixelWidth: number;
  readonly pixelHeight: number;
}

/** A change to one placement; everything left out stays as it was. */
export interface ImagePlacementChange {
  /** Another picture drawn in its place (only at this placement: other pages keep the old one). */
  readonly image?: PdfRef;
  /**
   * A matrix put in front of the placement's own (`cm` right before the `Do`): it maps the new
   * unit square into the old one, so `[w, 0, 0, h, x, y]` draws the picture into that part of
   * the old frame.
   */
  readonly matrix?: Matrix;
}

export interface ImagePlacementListing {
  readonly placements: readonly ImagePlacement[];
  /** The content could not be read whole, so nothing on the page can be edited safely. */
  readonly unreadable: boolean;
}
