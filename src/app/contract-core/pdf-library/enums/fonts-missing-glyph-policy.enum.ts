/** What drawing does with characters the font has no glyph for. */
export enum MissingGlyphPolicy {
  /** Throw {@link MissingGlyphError} before anything is drawn, so the caller can pick another font. */
  Throw = 'throw',
  /** Draw the font's .notdef glyph (usually an empty box) and report the characters in the run. */
  Notdef = 'notdef',
}
