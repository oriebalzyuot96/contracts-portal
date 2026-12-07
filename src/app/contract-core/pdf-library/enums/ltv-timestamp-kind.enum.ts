/** Where a timestamp token sits. */
export enum TimestampKind {
  /** An unsigned attribute of a signature (id-aa-signatureTimeStampToken). */
  Signature = 'signature',
  /** A document timestamp (/SubFilter /ETSI.RFC3161). */
  Document = 'document',
}
