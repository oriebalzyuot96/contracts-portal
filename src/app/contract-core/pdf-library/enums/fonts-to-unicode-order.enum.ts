/** Character order written to ToUnicode for a multi-character glyph drawn right to left. */
export enum ToUnicodeOrder {
  /** Reversed, as readers that rebuild logical order one character at a time (pdf.js, PDFium) need. */
  Visual = 'visual',
  /** Logical order, as ISO 32000 describes; such readers then show the characters reversed. */
  Logical = 'logical',
}
