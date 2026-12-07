export interface StripTextOptions {
  /** Operator index ranges (inclusive) to drop as well, such as the rules that underline text. */
  readonly drop?: readonly (readonly [number, number])[];
}
