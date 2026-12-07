import type { Rect } from '../page';
import type { FontLook } from './content-font-look.model';

export interface StyledSpan {
  /** The glyphs' box in view space. */
  readonly box: Rect;
  readonly text: string;
  readonly size: number;
  /** Fill colour as `RRGGBB`, or null when it could not be told (patterns, unknown spaces). */
  readonly color: string | null;
  readonly look: FontLook;
  /** A thin rule runs under the span. */
  underline: boolean;
  /** Single glyphs that stand for several letters (ligatures), with their text in reading order. */
  readonly clusters?: readonly GlyphCluster[];
  /** Drawn invisible (text render mode 3): words laid over a picture of them so they can be searched and copied. */
  readonly hidden?: boolean;
  /** How far each one-letter Latin glyph moves the pen, for telling a glyph the font names wrongly. */
  readonly advances?: GlyphAdvances;
}

/** Parallel lists, one entry per glyph in drawing order. Lists rather than objects: a long document has millions of glyphs. */
export interface GlyphAdvances {
  /** The letter the font says each glyph stands for. */
  readonly text: string;
  /** The middle of each glyph's box along x, in view space. */
  readonly x: readonly number[];
  /** Each glyph's advance from the font's widths, in font sizes (0.5 is half an em). */
  readonly advance: readonly number[];
}

export interface GlyphCluster {
  readonly box: Rect;
  readonly text: string;
}
