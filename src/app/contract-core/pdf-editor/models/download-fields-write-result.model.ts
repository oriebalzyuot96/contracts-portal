export interface FieldsWriteResult {
  bytes: Uint8Array;
  /** The ids of the fields that could not be written (an unsupported picture, a character no font has, a missing page). */
  skipped: string[];
}
