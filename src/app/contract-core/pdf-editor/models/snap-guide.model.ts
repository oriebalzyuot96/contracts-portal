/** A guide line shown while moving: vertical at `at` for `x`, horizontal for `y`, in page points. */
export interface SnapGuide {
  readonly axis: 'x' | 'y';
  readonly at: number;
}
