import type { PdfContext } from '../context';
import type { MissingGlyphPolicy } from '../enums/fonts-missing-glyph-policy.enum';
import type { TextDirection } from '../enums/fonts-text-direction.enum';
import type { ToUnicodeOrder } from '../enums/fonts-to-unicode-order.enum';
import type { ShapeOptions } from './fonts-shaper.types';

export interface GlyphRunOptions extends ShapeOptions {
  /** Characters without a glyph: throw (default) or draw .notdef and report them. */
  missingGlyphs?: MissingGlyphPolicy;
}

export interface EmbedTrueTypeOptions extends GlyphRunOptions {
  /** Embed only the glyphs used. Default true (CFF fonts are always embedded whole). */
  subset?: boolean;
  /** Embed even when the font's OS/2 fsType says it may not be embedded. Default false. */
  ignoreLicenseRestrictions?: boolean;
  /**
   * Write a /CIDSet listing the CIDs present in a subset font, which PDF/A-1 requires and later
   * parts allow. Default true.
   */
  cidSet?: boolean;
  /**
   * Character order in ToUnicode for a glyph that stands for several characters and is drawn right
   * to left (lam-alef and other Arabic ligatures). pdf.js and PDFium rebuild logical order by
   * reversing right-to-left text one character at a time, the characters of one glyph included,
   * so {@link ToUnicodeOrder.Visual} (default) makes copy and search return the text as typed in
   * those readers. {@link ToUnicodeOrder.Logical} follows ISO 32000 literally, for readers that
   * keep a glyph's characters together.
   */
  rtlLigatureOrder?: ToUnicodeOrder;
}

/** One glyph ready to be drawn: its CID and where it goes, in points from the text origin. */
export interface PlacedGlyph {
  readonly cid: number;
  readonly x: number;
  readonly y: number;
  readonly text: string;
}

export interface GlyphRun {
  readonly glyphs: readonly PlacedGlyph[];
  /** Advance of the whole line in points. */
  readonly width: number;
  readonly direction: TextDirection;
  /** Characters drawn as .notdef because the font has no glyph for them (each once). */
  readonly missing: readonly string[];
}

export interface WrappedParagraph {
  /** Direction chosen once for the whole paragraph; pass it when drawing each line. */
  readonly direction: TextDirection;
  /** Lines in logical order, without the spaces they were broken at. */
  readonly lines: readonly string[];
}

/** Anything with a document's object table (a PdfDocument). */
export interface FontHost {
  readonly context: PdfContext;
}

/** A font whose program is written late, once all text is drawn. */
export interface FinalizableFont {
  finalize(): void;
}

export interface HeightOptions {
  /** False measures from the baseline up (ascender only). */
  descender?: boolean;
}
