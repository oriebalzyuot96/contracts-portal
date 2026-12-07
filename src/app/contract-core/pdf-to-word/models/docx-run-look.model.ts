import type { DocxFontClass } from '../types/docx-font-class.types';

/** The look of a stretch of text; every field is optional because plain text carries none. */
export interface DocxRunLook {
  readonly bold?: boolean;
  readonly italic?: boolean;
  readonly underline?: boolean;
  /** Fill colour as `RRGGBB`. */
  readonly color?: string | null;
  /** The PDF font's family name, when known ("Times New Roman"). */
  readonly font?: string;
  readonly fontClass?: DocxFontClass;
  /** Background fill behind the text as `RRGGBB`. */
  readonly shade?: string;
  /** How far each letter is moved from the next, in font sizes, so the Word font sets a line as wide as the PDF had it. */
  readonly letterFit?: number;
}
