import type { ImageFormat } from '../enums/image-format.enum';
import type { ImagePageSize } from '../enums/image-page-size.enum';

export type { ImageFormat, ImagePageSize };

/** A picture ready to be a page: its file bytes as the PDF holds them, size in pixels and its turn. */
export interface ImagePageItem {
  readonly bytes: Uint8Array;
  readonly format: ImageFormat;
  readonly width: number;
  readonly height: number;
  /** Clockwise turn to show it upright: from the camera's orientation and the person's turns. */
  readonly turns: 0 | 90 | 180 | 270;
}

export interface ImagePageOptions {
  readonly size: ImagePageSize;
  /** Space around the picture, in points. */
  readonly margin: number;
}

export interface ImagePlacement {
  readonly pageWidth: number;
  readonly pageHeight: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Anticlockwise degrees. */
  readonly rotate: number;
}
