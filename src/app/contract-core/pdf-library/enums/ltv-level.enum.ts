/**
 * How far a signature goes towards long-term validation, judged by what is embedded only.
 * A hint for the UI: nothing here validates certificates or revocation responses.
 */
export enum LtvLevel {
  /** A signature with no timestamp. */
  Basic = 'basic',
  /** Carries a signature timestamp, or is covered by a document timestamp. */
  Timestamped = 'timestamped',
  /** Timestamped and has revocation data embedded. */
  LongTerm = 'long-term',
  /** Long-term, and a later document timestamp covers the validation data. */
  Archival = 'archival',
}
