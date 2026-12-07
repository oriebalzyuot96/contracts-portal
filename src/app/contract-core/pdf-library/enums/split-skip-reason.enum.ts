/** Why a bookmark at the split level did not start a part. */
export enum SplitSkipReason {
  /** The bookmark has no destination (or runs an action such as a link). */
  NoDestination = 'no-destination',
  /** The bookmark names a destination the document does not define. */
  UnresolvedDestination = 'unresolved-destination',
}
