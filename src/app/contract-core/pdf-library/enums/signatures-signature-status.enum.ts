/** Outcome of the integrity checks of one signature field; trust and later changes are reported separately. */
export enum SignatureStatus {
  Valid = 'valid',
  Invalid = 'invalid',
  Indeterminate = 'indeterminate',
  Unsigned = 'unsigned',
}
