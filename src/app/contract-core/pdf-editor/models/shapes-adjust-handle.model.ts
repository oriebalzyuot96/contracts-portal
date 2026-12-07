/**
 * A yellow diamond on a shape: the DrawingML adjust value it sets (key), where it sits in the
 * shape's own w x h box for the current values, and the value a pointer at (x, y) means.
 */
export interface AdjustHandle {
  readonly key: string;
  readonly fallback: number;
  at(w: number, h: number, get: (key: string) => number): readonly [number, number];
  to(x: number, y: number, w: number, h: number): number;
  max(w: number, h: number): number;
}
