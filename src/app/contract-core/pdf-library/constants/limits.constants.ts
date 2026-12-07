/**
 * Ceilings that keep a hostile file from exhausting the tab. They sit far above anything a real
 * contract PDF needs; crossing one raises {@link PdfLimitError} instead of hanging or crashing.
 */
export const PDF_LIMITS = {
  /** Arrays and dictionaries nested inside one another. */
  maxNesting: 256,
  /** Decoded bytes of a single stream. */
  maxDecodedStreamBytes: 256 * 1024 * 1024,
  /** References followed to resolve one object (a ref to a ref to ...). */
  maxRefChain: 32,
  /** Cross-reference sections followed through /Prev. */
  maxXrefSections: 4096,
  /** Highest object number accepted from a cross-reference section. */
  maxObjectNumber: 8_388_607,
  /** Page tree depth. */
  maxPageTreeDepth: 64,
  /** Filters applied to one stream. */
  maxFilters: 8,
  /** Objects copied in one deep copy. */
  maxCopiedObjects: 2_000_000,
} as const;
