/** X.509 key usage bits, in bit order. */
export enum KeyUsage {
  DigitalSignature = 'digitalSignature',
  NonRepudiation = 'nonRepudiation',
  KeyEncipherment = 'keyEncipherment',
  DataEncipherment = 'dataEncipherment',
  KeyAgreement = 'keyAgreement',
  KeyCertSign = 'keyCertSign',
  CrlSign = 'cRLSign',
  EncipherOnly = 'encipherOnly',
  DecipherOnly = 'decipherOnly',
}
