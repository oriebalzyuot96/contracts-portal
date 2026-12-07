import { PdfFindState } from '../enums/find-pdf-find-state.enum';

export interface PdfFindStatus {
  readonly query: string;
  /** The hit shown, counted from 1; 0 when none is. */
  readonly current: number;
  readonly total: number;
  readonly state: PdfFindState;
}
