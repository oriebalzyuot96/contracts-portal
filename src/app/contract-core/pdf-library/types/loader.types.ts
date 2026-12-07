export interface LoadReport {
  /** Byte offset of the `%PDF-` header (non-zero when junk precedes it). */
  headerOffset: number;
  /** Version from the header, such as 1.7. */
  version: string;
  /** Offset the last `startxref` points at, for incremental saves; -1 when the index was rebuilt. */
  startXref: number;
  /** Whether the newest section is an xref stream (an incremental save then writes one too). */
  xrefStream: boolean;
  /** Each section of the file, newest first: where it starts, for signature checks. */
  sections: number[];
}
