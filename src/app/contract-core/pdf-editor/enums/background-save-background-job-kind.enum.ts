/** The whole-file work that can run off the main thread. */
export enum BackgroundJobKind {
  Load = 'load',
  Save = 'save',
  Copy = 'copy',
}
