import type { DocxFontClass } from '../types/docx-font-class.types';

/** Text a PDF page shows turned off the horizontal: its box on the page and its direction in degrees clockwise. */
export interface DocxRotatedText {
  readonly text: string;
  /** The box the text covers on the page, in points from its top-left corner. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Clockwise from reading left to right: 90 reads downwards, 270 upwards. */
  readonly angle: number;
  readonly size: number;
  /** Fill colour as RRGGBB, when the page's content gives one. */
  readonly color?: string;
  readonly bold?: boolean;
  /** The font family the PDF drew it in, and the kind of face it is. */
  readonly font?: string;
  readonly fontClass?: DocxFontClass;
  /** Large turned text that repeats across the page or the document, or is light and slanted: drawn faint and behind the body text. */
  readonly watermark?: boolean;
}
