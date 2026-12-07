import { OcrBatchStage } from '../enums/ocr-batch-stage.enum';

export interface OcrBatchProgress {
  readonly stage: OcrBatchStage;
  /** Pages finished (recognised or skipped). */
  readonly done: number;
  readonly total: number;
  /** Page being read now, or null. */
  readonly page: number | null;
  /** Lines finished on the current page. */
  readonly linesDone: number;
  readonly linesTotal: number;
}
