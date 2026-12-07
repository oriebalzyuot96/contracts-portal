/** How each part produced by `splitByBookmarks` is named. */
export enum PartNameSource {
  /** The bookmark title, such as `Introduction`. */
  Title = 'title',
  /** The part number and the title, such as `02 - Introduction`, so files sort in order. */
  NumberedTitle = 'numbered-title',
}
