export enum ReadStatus {
  Idle = 'idle',
  Playing = 'playing',
  Paused = 'paused',
}

/** What the Read Aloud menu offers besides reading on from the caret. */
export enum ReadTarget {
  Selection = 'selection',
  Page = 'page',
  Clause = 'clause',
  Comments = 'comments',
  Comment = 'comment',
}
