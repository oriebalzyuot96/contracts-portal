/** One choice of a PDF library dropdown: its value and the translation key it is shown by. */
export interface FeatureSelectOption {
  readonly value: string | number;
  readonly key: string;
  readonly params?: Readonly<Record<string, string | number>>;
}
