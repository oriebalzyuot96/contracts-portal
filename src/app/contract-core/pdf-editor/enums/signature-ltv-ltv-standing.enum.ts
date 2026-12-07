/**
 * How well a signature is equipped to be checked years from now, judged only by what is embedded
 * in the file. It says nothing about whether the certificates are trusted.
 */
export enum LtvStanding {
  /** No timestamp: only the signer's own clock says when it was signed. */
  Basic = 'basic',
  Timestamped = 'timestamped',
  /** Timestamped, with revocation data embedded. */
  LongTerm = 'longTerm',
  /** Long-term, and a later document timestamp protects the embedded data. */
  Archival = 'archival',
}
