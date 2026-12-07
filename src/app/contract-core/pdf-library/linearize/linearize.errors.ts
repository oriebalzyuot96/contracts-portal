import { PdfSaveError } from '../errors';
import type { LinearizeRefusal } from '../enums/linearize-refusal.enum';

/** The document cannot be linearized as asked (encrypted, signed or empty). */
export class PdfLinearizeError extends PdfSaveError {
  constructor(
    readonly reason: LinearizeRefusal,
    message: string
  ) {
    super(message);
    this.name = 'PdfLinearizeError';
  }
}
