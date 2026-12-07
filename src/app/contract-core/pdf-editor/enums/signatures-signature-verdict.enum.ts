/** What the checks say about one signature field; certificate trust is never part of it. */
export enum SignatureVerdict {
  Valid = 'valid',
  InvalidDigest = 'invalidDigest',
  Invalid = 'invalid',
  WeakAlgorithm = 'weakAlgorithm',
  Unverified = 'unverified',
  Unsigned = 'unsigned',
}
