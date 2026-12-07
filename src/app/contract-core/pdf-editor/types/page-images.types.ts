import type { Matrix } from '@contract-core/pdf-library/types/graphics.types';
import type { PictureSource } from '../enums/image-tools-picture-source.enum';
import type { PageRect } from './page-objects.types';
import type { ImageEditKind } from '../enums/page-images-image-edit-kind.enum';
import type { ImageFit } from '../enums/page-images-image-fit.enum';

/** A picture drawn by a page, as the editor offers it. */
export interface PageImage {
  readonly id: string;
  readonly page: number;
  /** Which `Do` of the page's content draws it, with the picture's resource name. */
  readonly opIndex: number;
  readonly name: string;
  /** Where it is on the page as shown. */
  readonly rect: PageRect;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
  /** The picture's pixels can be read here, so it can be cut. */
  readonly croppable: boolean;
}

/** The pictures of one page; `unreadable` when its content could not be read whole. */
export interface PageImageListing {
  readonly images: readonly PageImage[];
  readonly unreadable: boolean;
}

/** A picture file to draw: its bytes and whether they are a PNG or a JPEG. */
export interface PictureFile {
  readonly bytes: Uint8Array;
  readonly source: PictureSource;
}

/** What changes in a picture; which fields count depends on the kind of edit. */
export interface PageImageChange {
  /** Move: the new frame on the page as shown. */
  readonly to?: PageRect;
  /** Replace: the new picture, and how it fills the old frame. */
  readonly picture?: PictureFile;
  readonly fit?: ImageFit;
  /** Crop: the part of the frame to keep, on the page as shown. */
  readonly keep?: PageRect;
}

/** One change to one picture of the page. */
export interface PageImageEdit extends PageImageChange {
  readonly kind: ImageEditKind;
  readonly page: number;
  readonly opIndex: number;
  readonly name: string;
}

/** How a picture is drawn: its matrix and its size in pixels. */
export interface PlacementFrame {
  readonly ctm: Matrix;
  readonly pixelWidth: number;
  readonly pixelHeight: number;
}

/** A rectangle of a picture in pixels, from its top-left corner. */
export interface PixelArea {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Cuts a part out of a picture file; the browser does it with a canvas. */
export interface ImageCropper {
  crop(file: { bytes: Uint8Array; mime: string }, area: PixelArea): Promise<PictureFile | null>;
}

/** The unit square region a cut keeps, and the pixels that make it. */
export interface CropPlan {
  readonly matrix: Matrix;
  readonly area: PixelArea;
}
