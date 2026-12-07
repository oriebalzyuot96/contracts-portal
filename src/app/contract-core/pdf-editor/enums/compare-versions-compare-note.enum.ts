/** Something the reader should know about a finished comparison. */
export enum CompareNote {
  /** The files differ so much that the changes shown are valid but not the shortest possible list. */
  Approximate = 'approximate',
  /** The text of at least one page could not be read, or only in part. */
  IncompleteText = 'incompleteText',
}
