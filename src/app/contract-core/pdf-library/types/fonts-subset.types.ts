export interface SubsetResult {
  readonly bytes: Uint8Array;
  /** Original glyph id -> glyph id in the subset. */
  readonly glyphMap: ReadonlyMap<number, number>;
  readonly numGlyphs: number;
}

export interface TableOffset {
  readonly tag: string;
  readonly offset: number;
}
