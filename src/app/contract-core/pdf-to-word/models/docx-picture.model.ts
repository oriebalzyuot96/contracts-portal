import type { DocxBackground } from './docx-background.model';

/** An image of a PDF page, cut out at its own place, in points from the page's top-left corner. */
export interface DocxPicture extends DocxBackground {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Text runs over the picture: it then sits behind the text. */
  readonly behind: boolean;
}
