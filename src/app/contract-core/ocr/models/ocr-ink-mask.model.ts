/** One byte per pixel: 1 where there is ink (dark on paper), 0 elsewhere. */
export interface OcrInkMask {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8Array;
}
