/** Whether a timestamp's message imprint matches the data it should cover. */
export enum ImprintStatus {
  Match = 'match',
  Mismatch = 'mismatch',
  /** The imprint uses a digest this engine cannot compute. */
  UnsupportedDigest = 'unsupported-digest',
  /** There was nothing to compare the imprint with. */
  NotChecked = 'not-checked',
}
