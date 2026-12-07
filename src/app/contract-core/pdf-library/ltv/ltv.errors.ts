import type { LtvErrorCode } from '../enums/ltv-error-code.enum';

/** An LTV operation could not be carried out; `code` says why. */
export class PdfLtvError extends Error {
  constructor(
    readonly code: LtvErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'PdfLtvError';
  }
}
