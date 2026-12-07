/** Where a part sits on the picture, in percent of the picture's width and height. */
export interface OcrRegionFrame {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}
