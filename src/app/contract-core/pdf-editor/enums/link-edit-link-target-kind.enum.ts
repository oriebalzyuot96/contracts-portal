/** Where a link goes. */
export enum LinkTargetKind {
  /** A web or mail address. */
  Url = 'url',
  /** A page of the same document. */
  Page = 'page',
  /** Anything else (another file, a script, a named place that is missing): kept as it is. */
  Other = 'other',
}
