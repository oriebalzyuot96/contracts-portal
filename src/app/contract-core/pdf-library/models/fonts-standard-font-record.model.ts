export interface StandardFontRecord {
  readonly widths: string;
  readonly kerns: string;
  /** Ascender and descender as the AFM gives them, falling back to the bounding box. */
  readonly ascender: number;
  readonly descender: number;
  /** Ascender and descender as the AFM gives them, 0 when it gives none. */
  readonly rawAscender: number;
  readonly rawDescender: number;
  readonly capHeight: number;
  readonly xHeight: number;
  readonly italicAngle: number;
  readonly bbox: readonly [number, number, number, number];
  readonly fixedPitch: boolean;
}
