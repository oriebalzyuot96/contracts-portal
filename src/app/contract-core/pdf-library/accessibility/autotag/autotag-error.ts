import { AutoTagErrorReason } from '../../enums/accessibility-autotag-report.enum';

/** Auto-tagging could not finish; the document was left exactly as it was. */
export class PdfAutoTagError extends Error {
  constructor(
    readonly reason: AutoTagErrorReason,
    message: string,
    options?: { cause?: unknown }
  ) {
    super(message, options);
    this.name = 'PdfAutoTagError';
  }

  /** Wraps any error as a {@link PdfAutoTagError}, keeping one that already is. */
  static from(error: unknown): PdfAutoTagError {
    if (error instanceof PdfAutoTagError) return error;
    const message = error instanceof Error ? error.message : String(error);
    return new PdfAutoTagError(
      AutoTagErrorReason.Failed,
      `Tagging failed and the document was not changed: ${message}`,
      { cause: error }
    );
  }
}
