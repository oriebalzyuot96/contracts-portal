/** Letters the reader returns for digits that look like them. */
export const DIGIT_LOOKALIKES: Readonly<Record<string, string>> = { O: '0', o: '0', I: '1', l: '1', '|': '1', S: '5', B: '8', Z: '2' };

/** A bank account number (IBAN): two letters, two check digits, then the account, mostly digits. */
export const IBAN_SHAPE = /^[A-Za-z]{2}\d{2}[A-Za-z0-9|]{8,30}$/;

/** The same with look-alike letters allowed in the two check digit places ("SAO380..."): a misread check digit must not hide the account number. */
export const IBAN_LOOSE_SHAPE = /^[A-Za-z]{2}[0-9OoIlSBZ|]{2}[A-Za-z0-9|]{8,30}$/;

/** In an IBAN, when at least this share of the account part is digits, every look-alike letter there is a digit. */
export const IBAN_DIGIT_SHARE = 0.7;
