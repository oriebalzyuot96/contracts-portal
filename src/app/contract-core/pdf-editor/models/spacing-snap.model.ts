import type { PdfGuideLine } from './model-pdf-guide-line.model';

/** A snap to an equal gap: the new position on one axis and the lines that show both gaps. */
export interface SpacingSnap {
  readonly x: number | null;
  readonly y: number | null;
  readonly guides: PdfGuideLine[];
}
