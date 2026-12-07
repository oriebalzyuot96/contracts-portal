export interface DecodedGlyph {
  /** The character code. */
  readonly code: number;
  /** Bytes the code took in the string. */
  readonly length: number;
  /** The text the glyph stands for ('' when the font does not say). */
  readonly unicode: string;
  /** Horizontal advance in text space units per unit font size (thousandths already divided out). */
  readonly width: number;
  /** Vertical advance (negative goes down), for vertical fonts. */
  readonly vAdvance: number;
  /** Position vector of a vertical glyph's origin, per unit font size. */
  readonly vOrigin: readonly [number, number];
  /** Word spacing applies: a single-byte code 32. */
  readonly isSpace: boolean;
  /** The text came from the embedded font program (no ToUnicode map). */
  readonly recovered?: boolean;
}
