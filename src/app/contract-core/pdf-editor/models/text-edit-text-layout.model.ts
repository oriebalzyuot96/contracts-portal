export interface TextLayout {
  readonly lines: readonly {
    readonly text: string;
    readonly width: number;
    readonly last: boolean;
    readonly top: number;
  }[];
  /** Height of all lines, in points. */
  readonly height: number;
}
