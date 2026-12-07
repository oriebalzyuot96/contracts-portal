import { SIGNATURE_LIMITS } from './signatures.constants';

/** Ceilings for validation data read from or written to a document. */
export const LTV_LIMITS = {
  /** Entries read from one of the DSS arrays (Certs, OCSPs, CRLs) or one VRI entry's arrays. */
  maxDssItems: 2000,
  /** VRI entries read. */
  maxVriEntries: SIGNATURE_LIMITS.maxSignatureFields * 4,
  /** Decoded bytes of one certificate or OCSP response. */
  maxItemBytes: 1024 * 1024,
  /** Decoded bytes of one CRL (they grow large for busy authorities). */
  maxCrlBytes: 32 * 1024 * 1024,
  /** Bytes of validation data accepted by one write. */
  maxWriteBytes: 128 * 1024 * 1024,
  /** Bytes a document-timestamp placeholder may reserve. */
  maxPlaceholderBytes: SIGNATURE_LIMITS.maxPlaceholderBytes,
  /** Smallest placeholder that can hold a real token. */
  minPlaceholderBytes: 256,
  /** Bytes of a timestamp token that are parsed. */
  maxTokenBytes: SIGNATURE_LIMITS.maxContentsBytes,
} as const;
