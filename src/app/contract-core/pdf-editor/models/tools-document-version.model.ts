/** One saved state of the document, kept in memory while the editor is open. */
export interface DocumentVersion {
  readonly id: number;
  readonly label: string;
  readonly at: Date;
  readonly bytes: Uint8Array;
  readonly pages: number;
}
