import { PdfImportFailure } from './enums/pdf-import-failure.enum';
export class PdfImportError extends Error {
  constructor(
    readonly failure: PdfImportFailure,
    readonly detail?: unknown
  ) {
    super(failure);
    this.name = 'PdfImportError';
  }
}
