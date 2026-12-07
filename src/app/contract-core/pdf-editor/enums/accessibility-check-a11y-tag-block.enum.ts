/** Why the document cannot be tagged here; the panel says so instead of offering the fix. */
export enum A11yTagBlock {
  /** Tagging rewrites the pages, which would break the digital signatures. */
  Signed = 'signed',
  /** The file is encrypted (a password or permissions), so it is not rewritten. */
  Encrypted = 'encrypted',
  /** The document is open for viewing, signing or review. */
  ViewOnly = 'viewOnly',
}
