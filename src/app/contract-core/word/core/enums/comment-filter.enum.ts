/** Which comments the comments panel lists. */
export enum CommentFilter {
  All = 'all',
  Open = 'open',
  Resolved = 'resolved',
  Mine = 'mine',
  Mentions = 'mentions',
}

/** Order of the comments panel: where the text is, or newest first. */
export enum CommentSort {
  Position = 'position',
  Time = 'time',
}
