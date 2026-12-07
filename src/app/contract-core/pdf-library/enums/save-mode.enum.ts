/** How a document is written back. */
export enum SaveMode {
  /** Rewrite the whole file from its roots. */
  Full = 'full',
  /** Append the changes after the original bytes, which stay untouched. */
  Incremental = 'incremental',
  /** Append when the file is signed or the change is small, else rewrite. */
  Auto = 'auto',
}
