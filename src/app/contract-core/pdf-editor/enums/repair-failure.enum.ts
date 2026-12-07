/** Why a file could not be opened at all. */
export enum RepairFailure {
  NotPdf = 'notPdf',
  Damaged = 'damaged',
  Unsafe = 'unsafe',
  /** The file needs a password to open; the editor does not ask for it. */
  Protected = 'protected',
}
