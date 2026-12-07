export interface RulerTick {
  /** Position along the ruler, in px from the start of the visible span. */
  readonly at: number;
  readonly major: boolean;
  readonly half: boolean;
  /** Centimetres, set where a number is drawn. */
  readonly label: number | null;
}
