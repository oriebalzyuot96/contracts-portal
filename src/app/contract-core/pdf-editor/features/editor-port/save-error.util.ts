import { PdfSaveErrorCode } from '@contract-core/pdf-library/enums/save-error-code.enum';
import { PdfSaveError } from '@contract-core/pdf-library/errors';

/** The library refused a save because it would invalidate the file's signatures. */
export function breaksSignatures(error: unknown): boolean {
  return error instanceof PdfSaveError && error.code === PdfSaveErrorCode.WouldInvalidateSignatures;
}
