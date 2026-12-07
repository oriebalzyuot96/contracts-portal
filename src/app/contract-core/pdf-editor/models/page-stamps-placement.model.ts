export interface Placement {
  /** The matrix's first four numbers: a unit step along the stamp and one across it. */
  readonly dx: number;
  readonly dy: number;
  /** The stamp's origin (text baseline start, picture bottom-left) in PDF user space. */
  readonly x: number;
  readonly y: number;
}
