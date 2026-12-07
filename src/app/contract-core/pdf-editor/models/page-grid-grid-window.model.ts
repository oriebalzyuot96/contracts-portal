/** First and last tile index to draw, inclusive; `last` is below `first` when nothing shows. */
export interface GridWindow {
  readonly first: number;
  readonly last: number;
}
