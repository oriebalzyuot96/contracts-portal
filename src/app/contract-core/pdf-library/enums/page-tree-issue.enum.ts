/** Why an entry of a page tree's /Kids could not be read as a page or a page node. */
export enum PageTreeIssue {
  /** The entry points at an object the file does not have (free, truncated or never written). */
  Missing = 'missing',
  /** The entry points at an object that is not a page or a page node (a font, an image). */
  NotAPage = 'not-a-page',
  /** The entry is a direct object, not a reference. */
  NotAReference = 'not-a-reference',
  /** The entry repeats a node already in the tree (a cycle or a page listed twice). */
  Repeated = 'repeated',
  /** The entry lies deeper than the page tree depth limit. */
  TooDeep = 'too-deep',
}
