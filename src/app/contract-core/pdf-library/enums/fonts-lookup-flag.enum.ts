/** OpenType lookup flag bits. */
export enum LookupFlag {
  RightToLeft = 0x1,
  IgnoreBaseGlyphs = 0x2,
  IgnoreLigatures = 0x4,
  IgnoreMarks = 0x8,
  UseMarkFilteringSet = 0x10,
  MarkAttachmentTypeMask = 0xff00,
}
