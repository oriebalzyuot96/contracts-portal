/** An account number (IBAN) has between these many characters, spaces ignored. */
export const IBAN_MIN_LENGTH = 15;
export const IBAN_MAX_LENGTH = 34;

/** The start of an account number: two letters and two check digits. */
export const IBAN_PREFIX = /^[A-Za-z]{2}\d{2}/;

/** A word of an account number that passes the check is confirmed: it is given at least this confidence, so it is not listed for review. */
export const IBAN_CONFIRMED_CONFIDENCE = 0.9;

/** A word of an account number that fails the check is marked with this confidence, below the review threshold. */
export const IBAN_FLAG_CONFIDENCE = 0.5;

/** The start of an account number with a look-alike letter read for a check digit ("SAO3"); it counts only for a word that is mostly digits. */
export const IBAN_LOOSE_PREFIX = /^[A-Za-z]{2}[0-9OoIlSBZ|]{2}/;

/** A word that starts like that is taken for an account number only when at least this share of it is digits. */
export const IBAN_LOOSE_DIGIT_SHARE = 0.6;
