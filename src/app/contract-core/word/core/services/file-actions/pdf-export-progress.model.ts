/** Long PDF export: layout, painting page copies, or writing the PDF file. */
export type PdfExportPhase = 'layout' | 'paint' | 'write';

export interface PdfExportProgress {
  readonly phase: PdfExportPhase;
  readonly done: number;
  readonly total: number;
}