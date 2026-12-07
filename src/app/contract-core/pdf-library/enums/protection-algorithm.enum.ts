/** Ciphers a document can be protected with on save. */
export enum ProtectionAlgorithm {
  /** AES-256, security handler V5/R6 (PDF 2.0). The default. */
  Aes256 = 'aes-256',
  /** AES-128, security handler V4/R4, for readers that predate PDF 2.0. */
  Aes128 = 'aes-128',
}
