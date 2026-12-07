/** Why splitting is not offered for the open file. */
export enum SplitBlockReason {
  /** The file is encrypted; its content is not copied into new, unprotected files. */
  Protected = 'protected',
  /** The file could not be read. */
  Unreadable = 'unreadable',
}
