/** What a person decided about one recognised region before it is brought in. */
export interface OcrRegionChoice {
  /** False leaves the region out. */
  readonly include: boolean;
  /** True brings the region in as plain text lines instead of a table, chart or shape. */
  readonly asText: boolean;
}
