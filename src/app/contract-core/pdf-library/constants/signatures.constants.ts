/**
 * Ceilings for signature handling. A real PAdES signature with a full chain, revocation data and a
 * timestamp stays well under 64 KiB; anything far beyond these is treated as hostile.
 */
export const SIGNATURE_LIMITS = {
  /** Decoded bytes of one /Contents value read for verification. */
  maxContentsBytes: 1024 * 1024,
  /** Bytes a placeholder may reserve when preparing a signature. */
  maxPlaceholderBytes: 512 * 1024,
  /** ASN.1 nesting depth. */
  maxDerDepth: 48,
  /** ASN.1 elements parsed in one structure. */
  maxDerNodes: 200_000,
  /** Certificates read from one CMS structure. */
  maxCertificates: 64,
  /** SignerInfos read from one CMS structure. */
  maxSigners: 16,
  /** Signature fields examined in one document. */
  maxSignatureFields: 500,
  /** Depth of the AcroForm field tree walked. */
  maxFieldDepth: 32,
  /** RSA keys shorter than this are reported as weak. */
  minRsaModulusBits: 2048,
  /** Changes after signing listed in a report (all are still counted). */
  maxReportedChanges: 500,
  /** Earlier revisions opened to look for signatures a later update removed. */
  maxRevisionsScanned: 16,
  /** Total size up to which byte ranges are joined for one WebCrypto digest call. */
  joinedDigestBytes: 4 * 1024 * 1024,
  /** Bytes fed to an incremental hash between turns of the event loop. */
  digestChunkBytes: 4 * 1024 * 1024,
  /** Objects visited when classifying changes made after a signature. */
  maxVisitedObjects: 500_000,
} as const;
