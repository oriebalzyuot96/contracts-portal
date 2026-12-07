/** A spot on a page: its index and the point in page points. */
export interface PageSpot {
  readonly page: number;
  readonly at: { x: number; y: number };
}
