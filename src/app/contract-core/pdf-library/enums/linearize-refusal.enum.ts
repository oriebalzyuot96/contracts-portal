/** Why a document cannot be linearized. */
export enum LinearizeRefusal {
  /** Encrypted files are refused: decrypt them first (a linearized file is written in the clear). */
  Encrypted = 'encrypted',
  /** Linearizing rewrites the whole file, which breaks its signatures. */
  Signed = 'signed',
  NoPages = 'no-pages',
}
