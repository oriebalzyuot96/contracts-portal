/** One line of the results list: the hit with a little of the text around it. */
export interface ResultRow {
  readonly index: number;
  readonly before: string;
  readonly match: string;
  readonly after: string;
}
