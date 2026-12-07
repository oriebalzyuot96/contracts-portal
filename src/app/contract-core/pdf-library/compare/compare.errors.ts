import type { CompareErrorCode } from '../enums/compare-error-code.enum';

/** The comparison could not be made at all (limits, encryption); partial problems are warnings. */
export class PdfCompareError extends Error {
  constructor(
    readonly code: CompareErrorCode,
    message: string
  ) {
    super(message);
    this.name = 'PdfCompareError';
  }
}
