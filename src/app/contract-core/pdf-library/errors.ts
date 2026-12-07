import { PdfSaveErrorCode } from './enums/save-error-code.enum';

/** The bytes are not a PDF this engine can read, even after trying to recover it. */
export class PdfParseError extends Error {
  constructor(
    message: string,
    readonly offset?: number
  ) {
    super(offset === undefined ? message : `${message} (at byte ${offset})`);
    this.name = 'PdfParseError';
  }
}

/** The file is encrypted and was opened without `ignoreEncryption`. */
export class PdfEncryptedError extends Error {
  constructor() {
    super(
      'The PDF is encrypted; open it with ignoreEncryption to read its structure without its content.'
    );
    this.name = 'PdfEncryptedError';
  }
}

/** A safety limit was hit (nesting, stream size, decompressed size): the input is treated as hostile. */
export class PdfLimitError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'PdfLimitError';
  }
}

/** The save asked for cannot be done safely (it would break signatures or keep redacted bytes). */
export class PdfSaveError extends Error {
  constructor(
    message: string,
    readonly code: PdfSaveErrorCode = PdfSaveErrorCode.Refused
  ) {
    super(message);
    this.name = 'PdfSaveError';
  }
}

/** An object was not of the type the caller asked for. */
export class PdfTypeError extends Error {
  constructor(expected: string, actual: string) {
    super(`Expected a PDF ${expected}, found ${actual}`);
    this.name = 'PdfTypeError';
  }
}
