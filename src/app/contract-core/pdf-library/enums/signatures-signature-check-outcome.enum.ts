/** Result of checking one signature value with a public key. */
export enum SignatureCheckOutcome {
  Valid = 'valid',
  Invalid = 'invalid',
  Unsupported = 'unsupported',
}
