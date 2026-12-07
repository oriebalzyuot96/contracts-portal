/** Where a picture tool is in its work. */
export enum ImageToolStage {
  /** Reading the document or the chosen files. */
  Preparing = 'preparing',
  Ready = 'ready',
  /** Rendering, writing or inserting. */
  Working = 'working',
  /** Packing files into the ZIP archive. */
  Zipping = 'zipping',
  Done = 'done',
  Cancelled = 'cancelled',
  Failed = 'failed',
  /** The document cannot be used (protected or unreadable). */
  Blocked = 'blocked',
}
