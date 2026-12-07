/** Where an object of the file lives, as its cross-reference entry says. */
export enum XrefEntryKind {
  Offset = 'offset',
  Compressed = 'compressed',
  Free = 'free',
}
