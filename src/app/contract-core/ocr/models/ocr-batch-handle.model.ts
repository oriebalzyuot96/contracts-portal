import type { OcrBatchSummary } from './ocr-batch-summary.model';

export interface OcrBatchHandle {
  readonly result: Promise<OcrBatchSummary>;
  cancel(): void;
}
