/** What a signature field of the document holds. */
export enum LtvEntryKind {
  Signature = 'signature',
  /** A timestamp over the whole document, not a person's signature. */
  DocumentTimestamp = 'documentTimestamp',
  Unsigned = 'unsigned',
}
