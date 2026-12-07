export interface Split {
  /** Start of the snake, relative to the box. */
  readonly x: number;
  readonly y: number;
  /** End of the snake, relative to the box. */
  readonly u: number;
  readonly v: number;
}
