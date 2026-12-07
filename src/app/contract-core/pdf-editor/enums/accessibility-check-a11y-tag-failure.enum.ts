/** Why tagging did not go through; the document is left as it was. */
export enum A11yTagFailure {
  Signed = 'signed',
  Encrypted = 'encrypted',
  /** The file was tagged in the meantime. */
  AlreadyTagged = 'alreadyTagged',
  /** A page has more content than the tagger reads. */
  TooLarge = 'tooLarge',
  Failed = 'failed',
}
