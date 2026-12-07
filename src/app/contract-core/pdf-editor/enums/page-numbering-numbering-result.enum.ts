/** How a change to the document ended. */
export enum NumberingResult {
  Done = 'done',
  /** The person declined the signature warning, or nothing was written. */
  Declined = 'declined',
  /** Needs a second click to confirm because the change cannot be taken back here. */
  Confirming = 'confirming',
  SignaturesKept = 'signaturesKept',
  Failed = 'failed',
}
