/** How taking in a file for the editor ended. */
export enum IntakeStatus {
  /** The file can be shown; `bytes` is what to show. */
  Ready = 'ready',
  /** The file cannot be opened (damaged, not a PDF, or password-protected); the repair notice explains why. */
  Unreadable = 'unreadable',
}
