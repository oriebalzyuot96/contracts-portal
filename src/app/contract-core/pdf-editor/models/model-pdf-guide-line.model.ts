export interface PdfGuideLine {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  /** `gap` marks an equal-spacing line; edge lines have no kind. */
  kind?: 'gap';
}
