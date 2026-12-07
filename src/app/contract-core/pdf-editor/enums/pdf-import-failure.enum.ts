/** Why a PDF could not be turned into Word content. */
export enum PdfImportFailure {
  NotPdf = 'notPdf',
  TooLarge = 'tooLarge',
  Encrypted = 'encrypted',
  NoText = 'noText',
  Failed = 'failed',
}
