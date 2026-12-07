import type { PdfArray, PdfDict } from '../objects';

/** The parts of an /AcroForm the builder writes to. */
export interface AcroFormHandle {
  readonly form: PdfDict;
  /** /Fields: the root fields. */
  readonly fields: PdfArray;
  /** /DR /Font. */
  readonly fonts: PdfDict;
  /** Whether the form had fields before the build. */
  readonly hadFields: boolean;
}
