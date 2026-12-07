/** What happened to a page as a whole. */
export enum PageChangeKind {
  Unchanged = 'unchanged',
  Modified = 'modified',
  Added = 'added',
  Removed = 'removed',
  Moved = 'moved',
}
