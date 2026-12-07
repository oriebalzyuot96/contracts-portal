/** Why a form field of the file cannot be added, shown on its row before anything is added. */
export enum FormImportSkipReason {
  /** A push button: an action, not a value. */
  Button = 'button',
  /** The screen does not offer this kind of field for the selected recipient. */
  NotOffered = 'not-offered',
  /** The field rules allow no more of this kind on its page (one signature per page, one QR code). */
  Limit = 'limit',
  /** Imported from another file, on a page the shown document does not have. */
  MissingPage = 'missing-page',
}
