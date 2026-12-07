/** Findings of the LTV report. */
export enum LtvProblemCode {
  ContentsUnreadable = 'contents-unreadable',
  ByteRangeInvalid = 'byte-range-invalid',
  CmsUnreadable = 'cms-unreadable',
  TimestampUnreadable = 'timestamp-unreadable',
  TimestampImprintMismatch = 'timestamp-imprint-mismatch',
  TimestampDigestUnsupported = 'timestamp-digest-unsupported',
  TimestampWithoutTime = 'timestamp-without-time',
  DssUnreadable = 'dss-unreadable',
}
