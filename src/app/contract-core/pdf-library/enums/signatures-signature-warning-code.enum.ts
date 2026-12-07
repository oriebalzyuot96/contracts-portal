/** Findings that do not change the status of a signature. */
export enum SignatureWarningCode {
  MultipleSigners = 'multiple-signers',
  SigningCertificateAttributeMissing = 'signing-certificate-attribute-missing',
  ContentTypeAttributeMismatch = 'content-type-attribute-mismatch',
  CertificateNotValidAtSigningTime = 'certificate-not-valid-at-signing-time',
  KeyUsageNotForSigning = 'key-usage-not-for-signing',
  BerSignedAttributes = 'ber-signed-attributes',
  TrailingDataInContents = 'trailing-data-in-contents',
  ByteRangeNotAtRevisionEnd = 'byte-range-not-at-revision-end',
  ChainIncomplete = 'chain-incomplete',
  ChainLinkInvalid = 'chain-link-invalid',
  TimestampUnreadable = 'timestamp-unreadable',
  TimestampImprintMismatch = 'timestamp-imprint-mismatch',
  TimestampSignatureInvalid = 'timestamp-signature-invalid',
}
