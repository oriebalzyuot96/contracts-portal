export interface PdfSelectOption<T> {
  value: T;
  label: string;
  /** Font family to preview the option in (font pickers). */
  font?: string;
}
