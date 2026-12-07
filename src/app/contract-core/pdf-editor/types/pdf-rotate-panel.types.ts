/** One choice in the Rotate dialog: its value, label and icon. */
export interface RotateOption<T> {
  readonly value: T;
  readonly labelKey: string;
  readonly icon: string;
}
