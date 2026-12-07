import { PDF_LIMITS } from './limits.constants';

/** Ceilings on what the protection code accepts from callers and from files. */
export const PROTECT_LIMITS = {
  /** UTF-16 units of a password before normalisation; far above the 127 bytes that count. */
  maxPasswordLength: 1024,
  /** Bytes of a prepared R6 password that take part in the hash (ISO 32000-2, 7.6.4.3.3). */
  maxModernPasswordBytes: 127,
  /** Bytes of a padded R4 password (ISO 32000-2, algorithm 2). */
  maxLegacyPasswordBytes: 32,
  /** Rounds of the R6 hash before a file is treated as hostile (a real one ends near 64 to 120). */
  maxHashRounds: 4096,
  /** Bytes of a file accepted for protecting or unprotecting. */
  maxFileBytes: PDF_LIMITS.maxDecodedStreamBytes,
  /** Arrays and dictionaries nested inside one object. */
  maxNesting: PDF_LIMITS.maxNesting,
} as const;
