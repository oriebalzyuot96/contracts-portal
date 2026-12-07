/** A change the panel writes in one go, announced while it runs. */
export enum A11yBatchKind {
  /** Tag this document. */
  Tag = 'tag',
  /** Fix all safe items: language, title shown by viewers and tagging, with one confirmation. */
  FixAll = 'fixAll',
}
