/** Why a save was refused. */
export enum PdfSaveErrorCode {
  /** The save was refused for a reason given only in the message (subclasses add their own). */
  Refused = 'refused',
  /** An incremental save was asked for, but the file's index was not intact. */
  IncrementalUnavailable = 'incremental-unavailable',
  /** An incremental save would keep bytes that were removed (redaction, removed pages). */
  KeepsRemovedContent = 'keeps-removed-content',
  /** The save would invalidate the file's signatures; `allowBreakingSignatures` permits it. */
  WouldInvalidateSignatures = 'would-invalidate-signatures',
}
