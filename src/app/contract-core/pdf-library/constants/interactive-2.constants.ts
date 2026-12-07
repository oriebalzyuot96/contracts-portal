/** Ceilings for walking trees a hostile file can make cyclic or enormous. */
export const INTERACTIVE_LIMITS = {
  /** Depth of the field tree, outline tree, name and number trees. */
  maxTreeDepth: 64,
  /** Nodes visited in one field tree. */
  maxFieldNodes: 100_000,
  /** Outline items read. */
  maxOutlineItems: 100_000,
  /** Nodes visited in one name or number tree. */
  maxTreeNodes: 100_000,
  /** Entries read from one name or number tree. */
  maxTreeEntries: 1_000_000,
  /** Annotations read on one page. */
  maxAnnotationsPerPage: 50_000,
  /** Bytes of an XMP packet that are parsed. */
  maxXmpBytes: 16 * 1024 * 1024,
} as const;
