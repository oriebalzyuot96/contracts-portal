import type { DocxBackground } from './docx-background.model';
import type { DocxPicture } from './docx-picture.model';
import type { DocxRotatedText } from './docx-rotated-text.model';
import type { DocxShape } from './docx-shape.model';
import type { DocxSourceLine } from './docx-source-line.model';
import type { RuledTable } from '../pdf-docx-ruled';
import type { TextBoxSource } from '../pdf-docx-boxes';

/** One PDF page: its size in points and its lines, top to bottom. */
export interface DocxSourcePage {
  readonly width: number;
  readonly height: number;
  readonly lines: readonly DocxSourceLine[];
  /** The whole page's graphics as one picture, for pages that cannot be taken apart. */
  readonly background?: DocxBackground;
  readonly pictures?: readonly DocxPicture[];
  readonly shapes?: readonly DocxShape[];
  /** Grids drawn with rules, found from `shapes`; the shapes they are drawn with are no longer in `shapes`. */
  readonly ruledTables?: readonly RuledTable[];
  /** Painted boxes that hold text, found from `shapes`; their shapes are no longer in `shapes`. */
  readonly textBoxes?: readonly TextBoxSource[];
  /** Shrinks the space and line heights of the page so that it fits its page (1 leaves them). */
  readonly fitScale?: number;
  /** Write each line of a paragraph as its own line of the paragraph (a line break), so the copy cannot re-wrap. */
  readonly hardBreaks?: boolean;
  /** Text turned off the horizontal. */
  readonly rotated?: readonly DocxRotatedText[];
}
