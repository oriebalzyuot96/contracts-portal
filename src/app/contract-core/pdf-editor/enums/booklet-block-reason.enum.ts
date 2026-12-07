/** Why a booklet is not offered for the open file. */
export enum BookletBlockReason {
  /** The file is encrypted; its content is not copied into a new, unprotected file. */
  Protected = 'protected',
  /** The file is digitally signed; a booklet is a new file and would not carry the signatures. */
  Signed = 'signed',
  /** The file could not be read. */
  Unreadable = 'unreadable',
}
