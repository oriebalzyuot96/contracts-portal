/** How the last replace went. */
export enum ReplaceOutcome {
  Replaced = 'replaced',
  NothingFound = 'nothingFound',
  /** The person declined to invalidate the file's signatures. */
  Declined = 'declined',
}
