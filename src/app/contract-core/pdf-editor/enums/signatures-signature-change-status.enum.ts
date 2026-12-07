/** Whether the document changed after a signature was made. */
export enum SignatureChangeStatus {
  Unchanged = 'unchanged',
  Allowed = 'allowed',
  Disallowed = 'disallowed',
  Unknown = 'unknown',
}
