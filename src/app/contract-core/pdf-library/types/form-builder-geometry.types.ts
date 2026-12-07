/** A page rotation the format allows. */
export type QuarterTurn = 0 | 90 | 180 | 270;

/** The crop box of a page in user space and the page's rotation. */
export interface PageFrame {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly rotation: QuarterTurn;
}

/** A widget as the viewer shows it: upright width and height, and the page rotation it undoes. */
export interface WidgetBox {
  readonly width: number;
  readonly height: number;
  readonly rotation: QuarterTurn;
}
