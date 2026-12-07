import { PDF_LIMITS } from './limits.constants';

/**
 * Ceilings for font parsing, subsetting and shaping. Real fonts (including large CJK fonts) sit far
 * below them.
 */
export const FONT_LIMITS = {
  /** Size of a font file. */
  maxFontBytes: 64 * 1024 * 1024,
  /** Tables in the table directory. */
  maxTables: 256,
  /** Glyphs (the format cannot address more). */
  maxGlyphs: 65535,
  /** Components a composite glyph may nest through. */
  maxCompositeDepth: Math.min(16, PDF_LIMITS.maxNesting),
  /** Components in one composite glyph. */
  maxComponents: 1024,
  /** cmap segments or groups. */
  maxCmapSegments: 1_000_000,
  /** Lookups a contextual lookup may call through (nested). */
  maxLookupRecursion: 8,
  /** Lookup applications while shaping one run, relative to the run length (plus a constant). */
  maxOperationsPerGlyph: 4096,
  /** Glyphs a run may grow to through multiple substitutions, relative to its input length. */
  maxGlyphGrowth: 8,
  /** Code points shaped in one call. */
  maxTextLength: 1_000_000,
  /** Lookups in a GSUB or GPOS lookup list, subtables per lookup, records in a list. */
  maxLayoutRecords: 65535,
} as const;
