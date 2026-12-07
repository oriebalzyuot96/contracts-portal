/** Why preparing a signature or injecting its value failed. */
export enum SignaturePreparationErrorCode {
  Encrypted = 'encrypted',
  NoPages = 'no-pages',
  PageOutOfRange = 'page-out-of-range',
  PlaceholderTooLarge = 'placeholder-too-large',
  PlaceholderNotFound = 'placeholder-not-found',
  FieldNameTaken = 'field-name-taken',
  CertificationNotFirst = 'certification-not-first',
  UnsupportedSubfilter = 'unsupported-subfilter',
  SignatureTooLarge = 'signature-too-large',
  InvalidSignatureHex = 'invalid-signature-hex',
  InvalidCms = 'invalid-cms',
}
