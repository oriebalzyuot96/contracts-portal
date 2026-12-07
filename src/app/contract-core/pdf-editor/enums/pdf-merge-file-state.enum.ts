/** What reading one chosen file found. */
export enum MergeFileState {
  Reading = 'reading',
  Ready = 'ready',
  /** The file needs a password. */
  Protected = 'protected',
  /** The file is not a PDF or is too damaged to read. */
  Unreadable = 'unreadable',
}
