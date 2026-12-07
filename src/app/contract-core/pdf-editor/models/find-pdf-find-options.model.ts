export interface PdfFindOptions {
  readonly caseSensitive: boolean;
  readonly entireWord: boolean;
  /** Off: a search ignores diacritics (Arabic harakat, accents). */
  readonly matchDiacritics: boolean;
}
