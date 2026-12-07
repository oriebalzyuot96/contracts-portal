/** Why another PDF picked for its form fields could not be read. */
export enum FormImportFileError {
  /** It is password-protected. */
  Encrypted = 'encrypted',
  /** It is not a PDF, or it is damaged. */
  Invalid = 'invalid',
}
