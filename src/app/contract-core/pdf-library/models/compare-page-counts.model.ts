export interface PageCounts {
  /** Words of each page inside any change. */
  readonly changed: Int32Array;
  /** Words of each page inside a pure addition (later version) or removal (earlier version). */
  readonly whole: Int32Array;
}
