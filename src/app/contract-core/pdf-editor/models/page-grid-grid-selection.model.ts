/** What is chosen in the grid: the pages, where a Shift range starts, and the page with the keyboard focus. */
export interface GridSelection {
  readonly selected: ReadonlySet<number>;
  readonly anchor: number | null;
  readonly focus: number;
}
