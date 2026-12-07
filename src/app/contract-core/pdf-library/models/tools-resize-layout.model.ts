export interface ResizeLayout {
  /** The content's scale (1 when its size is kept). */
  readonly scale: number;
  /** Where the content's top-left lands on the new page, in shown points. */
  readonly dx: number;
  readonly dy: number;
}
