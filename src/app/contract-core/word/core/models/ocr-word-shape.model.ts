/** A shape to add to the document: a DrawingML preset at a place on the page, in CSS pixels. */
export interface OcrWordShape {
  readonly geometry: string;
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
  /** Fill and outline as "#rrggbb"; a null fill is an outline only. */
  readonly fill: string | null;
  readonly line: string;
  readonly lineWidthPt: number;
  readonly arrow: boolean;
  /** A straight line runs from the bottom-left towards the top-right (flipped), or from its right end. */
  readonly flipV?: boolean;
  readonly flipH?: boolean;
  /** The text found inside the shape, as one line; the shape then becomes a text box. */
  readonly text?: string;
  /** Whether the text is Arabic (right to left). */
  readonly rightToLeft?: boolean;
}
