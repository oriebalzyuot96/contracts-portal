/** One absolute path segment; C carries two control points then the end, Z none. */
export type PathSegment =
  | { readonly op: 'M' | 'L'; readonly pts: readonly [number, number][] }
  | {
      readonly op: 'C';
      readonly pts: readonly [[number, number], [number, number], [number, number]];
    }
  | { readonly op: 'Z'; readonly pts: readonly [] };
