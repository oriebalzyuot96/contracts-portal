/** Axis-aligned rectangle in pixels of the image that was recognised (origin top-left). */
export interface OcrBox {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}
