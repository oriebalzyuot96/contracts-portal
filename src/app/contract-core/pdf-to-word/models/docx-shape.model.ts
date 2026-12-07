/** A painted rectangle or ruled line of a PDF page, in points from the page's top-left corner. */
export interface DocxShape {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Fill colour as `RRGGBB`, or null for an outline only. */
  readonly fill: string | null;
  /** Outline colour as `RRGGBB`, or null for none. */
  readonly stroke: string | null;
  /** Outline width in points. */
  readonly strokeWidth: number;
  /** A ruled line along the box's longer side rather than a rectangle. */
  readonly line: boolean;
}
