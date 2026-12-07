export enum FontMatchStatus {
  /** The line was opened and left alone, so the page keeps its own font. */
  Original = 'original',
  /** Written in a font that stands in for the one chosen: the PDF standard font or the app's own. */
  Matched = 'matched',
  /** Written in an embedded substitute because the chosen font cannot be written as it is. */
  Replaced = 'replaced',
}
