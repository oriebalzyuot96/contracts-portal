import type { DocxParagraph } from './docx-paragraph.model';

/** A box anchored to the page that holds paragraphs of its own. */
export interface DocxTextBox {
  /** The box in points from the page's top-left corner, before any rotation. */
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  readonly fill: string | null;
  readonly stroke: string | null;
  readonly strokeWidth: number;
  readonly paragraphs: readonly DocxParagraph[];
  /** Clockwise rotation of the box in degrees. */
  readonly rotation?: number;
  /** The text runs bottom to top (270) or top to bottom (90) inside an upright box. */
  readonly vertical?: 90 | 270;
  /** The text never wraps inside the box: it holds one line that the PDF already broke. */
  readonly noWrap?: boolean;
  /** The box sits behind the body text instead of in front of it. */
  readonly behind?: boolean;
}
