/** How a list item is labelled; a change of kind starts a new list. */
export enum ListLabelKind {
  Bullet = 'bullet',
  /** Western, Arabic-Indic or Persian digits, dotted ("2.1") or not. */
  Number = 'number',
  LatinLetter = 'latin-letter',
  ArabicLetter = 'arabic-letter',
  Roman = 'roman',
}
