/** Whether the changes after a signed revision are ones the signature permits. */
export enum ModificationStatus {
  Unmodified = 'unmodified',
  Allowed = 'allowed',
  Disallowed = 'disallowed',
  Unknown = 'unknown',
}
