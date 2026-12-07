/** What the first directory of a TIFF file says about its pixels. */
export interface OcrTiffHeader {
  readonly width: number;
  readonly height: number;
  readonly bits: number;
  readonly compression: number;
  readonly photometric: number;
  readonly samples: number;
  readonly rowsPerStrip: number;
  readonly planar: number;
  readonly stripOffsets: readonly number[];
  readonly stripCounts: readonly number[];
  /** Palette entries as 16-bit red, green and blue values, red first (empty without a palette). */
  readonly colourMap: readonly number[];
}
