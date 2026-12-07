/** A hash fed in pieces. */
export interface IncrementalHash {
  update(data: Uint8Array): this;
  /** The digest; no more data may be added after it. */
  digest(): Uint8Array;
}
