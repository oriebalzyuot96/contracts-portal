import type { ProtectErrorCode } from '../enums/protect-error-code.enum';

/** Protecting, inspecting or unprotecting a document failed; `code` says why. */
export class PdfProtectError extends Error {
  constructor(
    readonly code: ProtectErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'PdfProtectError';
  }
}
