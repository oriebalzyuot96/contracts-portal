/** The answer to "this change invalidates the file's signatures: go on?". */
export enum SignatureBreakAnswer {
  /** Nothing in the open file is known to be signed, so nobody was asked. */
  NotSigned = 'notSigned',
  /** The person agreed to invalidate the signatures. */
  Agreed = 'agreed',
  Cancelled = 'cancelled',
}
