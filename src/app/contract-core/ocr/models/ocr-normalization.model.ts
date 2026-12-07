export interface OcrNormalization {
  /** Per-plane mean and deviation, on a 0..1 scale, in the order the network expects its planes. */
  readonly mean: readonly [number, number, number];
  readonly deviation: readonly [number, number, number];
  /** True when plane 0 holds blue (the order these models were trained with). */
  readonly blueFirst: boolean;
}
