/** The parts of a pdf.js text item the detector reads; `transform[4..5]` is the baseline origin. */
export interface PdfTextItem {
  readonly str: string;
  readonly transform: readonly number[];
  readonly width: number;
  readonly height: number;
}
