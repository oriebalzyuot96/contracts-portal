/** Bounds on what the QR encoder accepts; crossing one raises a typed error before any work is done. */
export const QR_LIMITS = {
  /** Largest byte-mode payload any symbol holds (version 40, level L). */
  maxPayloadBytes: 2953,
  minVersion: 1,
  maxVersion: 40,
  /** Quiet zone the standard asks for, in modules. */
  defaultQuietZone: 4,
  /** Widest quiet zone accepted, in modules. */
  maxQuietZone: 64,
} as const;
