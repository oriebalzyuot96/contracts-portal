import { OcrBatchStage } from '../enums/ocr-batch-stage.enum';

export interface OcrBatchSummary {
  readonly stage: OcrBatchStage;
  readonly recognised: number;
  readonly skipped: number;
  readonly error: Error | null;
}
