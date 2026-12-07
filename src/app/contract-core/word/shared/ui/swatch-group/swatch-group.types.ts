export interface SwatchOption<T = string> {
  value: T;
  label: string;
  /** A CSS colour, normally a token reference such as `var(--palette-teal)`. */
  color: string;
  testId?: string;
}
