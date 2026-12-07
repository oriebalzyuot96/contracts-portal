/** Why a file is handed over as it is, without the chosen options. */
export enum ExportBlockReason {
  /** Rewriting a signed file would break its signatures. */
  Signed = 'signed',
  /** The file is protected and cannot be read to rewrite it. */
  Protected = 'protected',
}
