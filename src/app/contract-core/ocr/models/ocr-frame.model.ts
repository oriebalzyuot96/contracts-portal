/** A part of a picture, as shares (0..1) of its width and height. */
export interface OcrFrame {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}
