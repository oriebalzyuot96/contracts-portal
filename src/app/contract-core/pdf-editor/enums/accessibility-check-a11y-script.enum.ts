/** The writing system most of a document's text is in, read from a sample of its first pages. */
export enum A11yScript {
  Arabic = 'arabic',
  Latin = 'latin',
  /** No letters were found (a scan, or pages of pictures). */
  None = 'none',
}
