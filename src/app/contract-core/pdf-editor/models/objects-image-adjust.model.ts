/** Draws an image file (a data URL) stretched to the box, at `opacity`, as a PNG. */
/** A picture's turn, mirroring and crop (each side's share cut off, 0 to 0.45). */
export interface ImageAdjust {
  readonly rotate?: 0 | 90 | 180 | 270;
  readonly flipH?: boolean;
  readonly flipV?: boolean;
  readonly crop?: {
    readonly top: number;
    readonly right: number;
    readonly bottom: number;
    readonly left: number;
  };
}
