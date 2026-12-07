/** Pixels handed to the engine: RGBA, row-major, 4 bytes per pixel. */
export interface OcrImage {
  readonly width: number;
  readonly height: number;
  readonly data: Uint8ClampedArray | Uint8Array;
}
