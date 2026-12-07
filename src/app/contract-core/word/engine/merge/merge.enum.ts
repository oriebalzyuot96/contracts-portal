export enum DataFileError {
  Empty = 'empty',
  Unreadable = 'unreadable',
  Unsupported = 'unsupported',
}

/** What a mail merge writes. */
export enum MergeOutput {
  /** One .docx per record, together in a .zip. */
  Files = 'files',
  /** One .docx with every record, each starting on a new page. */
  Combined = 'combined',
}
