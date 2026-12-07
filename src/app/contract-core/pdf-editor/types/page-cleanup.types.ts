import type { ResizeFit } from '@contract-core/pdf-library/types/tools-resize-fit.types';
import type { ShownMargins } from '@contract-core/pdf-library/models/tools-shown-margins.model';

export type { ResizeFit, ShownMargins };

/** Which way the target size is turned for each page being resized. */
export type ResizeOrientation = 'keep' | 'portrait' | 'landscape';

/** Pages (0-based) deleted together, one change. */
export interface RemoveBlankEdit {
  readonly kind: 'removeBlank';
  readonly pages: readonly number[];
}

/** Pages cropped by margins in shown points. `page` is the one shown afterwards. */
export interface CropEdit {
  readonly kind: 'crop';
  readonly page: number;
  readonly pages: readonly number[];
  readonly margins: ShownMargins;
  /** Also cut the media box, so the cropped area cannot be shown by any viewer. */
  readonly permanent: boolean;
}

/** Pages put on a page of another size. Width and height are points, before the orientation. */
export interface ResizeEdit {
  readonly kind: 'resize';
  readonly page: number;
  readonly pages: readonly number[];
  readonly width: number;
  readonly height: number;
  readonly fit: ResizeFit;
  readonly orientation: ResizeOrientation;
}

export type CleanupEdit = RemoveBlankEdit | CropEdit | ResizeEdit;

/** A field's place after a page edit; size is given when the edit scales it. */
export interface RemappedField {
  readonly page: number;
  readonly x: number;
  readonly y: number;
  readonly width?: number;
  readonly height?: number;
}

export interface FieldBox {
  readonly page: number;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

export interface PageSizePoints {
  readonly width: number;
  readonly height: number;
}
