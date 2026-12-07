import { SignaturePreparationErrorCode } from '../enums/signatures-signature-preparation-error-code.enum';
/** Malformed or hostile DER/BER input; `offset` is where in the buffer reading stopped. */
export class Asn1Error extends Error {
  constructor(
    message: string,
    readonly offset: number
  ) {
    super(`${message} (at byte ${offset})`);
    this.name = 'Asn1Error';
  }
}

/** The bytes parse as ASN.1 but are not the CMS or X.509 structure expected. */
export class CmsFormatError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'CmsFormatError';
  }
}

/** Preparing a signature placeholder or injecting the signature into it failed. */
export class SignaturePreparationError extends Error {
  constructor(
    readonly code: SignaturePreparationErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'SignaturePreparationError';
  }
}
