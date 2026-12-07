import type { TextDirection } from '../enums/fonts-text-direction.enum';

export interface ShapedGlyph {
  readonly gid: number;
  /** The text this glyph stands for (empty for the second and later glyphs of a decomposition). */
  readonly text: string;
  /** Where the glyph is drawn, in font units from the line's origin. */
  readonly x: number;
  readonly y: number;
  /** Pen advance after this glyph in visual order (0 for attached marks). */
  readonly advance: number;
  /** True when the glyph belongs to a right-to-left run. */
  readonly rtl: boolean;
}

export interface ShapedLine {
  /** Glyphs in visual (left to right drawing) order. */
  readonly glyphs: readonly ShapedGlyph[];
  /** Total advance in font units. */
  readonly advance: number;
  readonly unitsPerEm: number;
  /** Resolved paragraph direction: {@link TextDirection.Ltr} or {@link TextDirection.Rtl}. */
  readonly direction: TextDirection;
}

export interface ShapeOptions {
  /** Paragraph direction; {@link TextDirection.Auto} (default) takes it from the first strong character. */
  direction?: TextDirection;
  /** GPOS kerning. Default true. */
  kerning?: boolean;
  /** Standard ligatures (liga, clig). Default true; required ligatures (rlig, lam-alef) always apply. */
  ligatures?: boolean;
}

export interface ShapedRun {
  readonly glyphs: ShapedGlyph[];
  readonly advance: number;
}
