/** One shortcut: each entry of `keys` is one way to press it, a list of keys held together. */
export interface PdfShortcut {
  readonly keys: readonly (readonly string[])[];
  /** Translation key of what it does. */
  readonly label: string;
}
