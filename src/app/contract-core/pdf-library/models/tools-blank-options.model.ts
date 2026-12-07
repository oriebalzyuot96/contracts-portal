export interface BlankOptions {
  /** Text, lines and pictures wholly inside the top and bottom bands do not count. */
  readonly ignoreHeadersFooters: boolean;
  /** Shapes and pictures together may cover this share of the page (percent) and it is still blank. */
  readonly tolerance: number;
}
