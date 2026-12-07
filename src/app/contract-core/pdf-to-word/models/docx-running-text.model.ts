import type { DocxHeaderLine } from './docx-header-line.model';

/** What the header and footer of the Word document hold, found from lines that repeat on pages. */
export interface DocxRunningText {
  readonly header: readonly DocxHeaderLine[];
  readonly footer: readonly DocxHeaderLine[];
}
