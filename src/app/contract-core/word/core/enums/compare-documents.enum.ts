/** Which of the two files a Compare documents slot holds. */
export enum CompareSide {
  Original = 'original',
  Revised = 'revised',
}

/** Where a compared document comes from. */
export enum CompareSource {
  Current = 'current',
  File = 'file',
}
