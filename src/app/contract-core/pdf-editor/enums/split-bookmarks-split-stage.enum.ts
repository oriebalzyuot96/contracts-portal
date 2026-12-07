/** Where splitting the open document stands. */
export enum SplitStage {
  /** Reading the bookmarks. */
  Checking = 'checking',
  /** Nothing to split: no bookmarks, or the file is blocked. */
  Unavailable = 'unavailable',
  /** Working out the parts for the chosen level and names. */
  Analysing = 'analysing',
  /** The parts are known and can be downloaded. */
  Ready = 'ready',
  /** Writing the parts' files. */
  Saving = 'saving',
  /** Packing the parts into one ZIP file. */
  Zipping = 'zipping',
  /** One part was downloaded. */
  PartDone = 'part-done',
  /** The ZIP file was downloaded. */
  ZipDone = 'zip-done',
  Cancelled = 'cancelled',
  Failed = 'failed',
}
