/** Result of checking a certificate's signature with the key of the next certificate in the CMS. */
export enum ChainLinkStatus {
  Valid = 'valid',
  Invalid = 'invalid',
  Unsupported = 'unsupported',
  IssuerNotPresent = 'issuer-not-present',
}
