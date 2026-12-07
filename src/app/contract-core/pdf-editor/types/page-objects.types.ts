import type { FrameHandle } from '../enums/page-objects-frame-handle.enum';

/** A rectangle of a page as shown, in PDF points from its top-left corner. */
export interface PageRect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Something on a page that can be picked: a picture, a link area. */
export interface PageFrame {
  readonly id: string;
  readonly page: number;
  readonly rect: PageRect;
  /** What a screen reader announces for it. */
  readonly label: string;
}

/** The frame being changed: where it is now, and the area it must stay inside. */
export interface ActiveFrame {
  readonly page: number;
  readonly rect: PageRect;
  readonly within: PageRect;
  /** Show the frame as a crop over the picture it lies on. */
  readonly crop: boolean;
}

/** A drag under way, in points of the page it is on. */
export interface FrameDrag {
  readonly handle: FrameHandle;
  readonly startX: number;
  readonly startY: number;
  readonly start: PageRect;
  /** Points per screen pixel of the page. */
  readonly scale: number;
}

/** A box on the screen, in pixels of the viewport. */
export interface ScreenBox {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

/** A frame placed on the screen. */
export interface PlacedFrame extends ScreenBox {
  readonly id: string;
  readonly label: string;
}
