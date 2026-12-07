import type { BinaryReader } from '../fonts/truetype/binary-reader';
import type { AttachKind } from '../enums/fonts-attach-kind.enum';
import type { FeatureTag } from '../enums/fonts-feature-tag.enum';
import type { GlyphClass } from '../enums/fonts-glyph-class.enum';

export interface Lookup {
  readonly index: number;
  readonly type: number;
  readonly flag: number;
  readonly markFilteringSet: number;
  /** Each subtable as a reader starting at the subtable (extension subtables already resolved). */
  readonly subtables: readonly BinaryReader[];
}

export interface GlyphInfo {
  gid: number;
  /** Indices of the code points this glyph stands for (in the line's code point array). */
  chars: number[];
  /** Feature bits this glyph takes part in (Arabic forms). */
  mask: number;
  glyphClass: GlyphClass;
  /** For marks inside a ligature: the ligature component they sit on (1-based), 0 when unknown. */
  ligComponent: number;
  /** Components of a ligature glyph (0 for other glyphs). */
  ligComponents: number;
}

export interface GlyphPosition {
  xAdvance: number;
  xOffset: number;
  yOffset: number;
  attachTo: number;
  attachKind: AttachKind;
  /** Mark: offset from the base glyph's origin. Cursive: vertical offset from the parent. */
  attachDx: number;
  attachDy: number;
}

export interface FeatureStage {
  /** Feature tags applied together (their lookups merged in lookup-list order). */
  readonly features: readonly FeatureTag[];
}

/** Bit a glyph must carry for a feature to apply to it; features not listed apply to all glyphs. */
export type FeatureMasks = Partial<Readonly<Record<FeatureTag, number>>>;

export interface ValueRecord {
  xPla: number;
  yPla: number;
  xAdv: number;
}

export interface Anchor {
  readonly x: number;
  readonly y: number;
}
