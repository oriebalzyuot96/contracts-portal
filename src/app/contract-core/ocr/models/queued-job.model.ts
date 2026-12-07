import type { OcrJobToken } from './ocr-job-token.model';

export interface QueuedJob {
  cancelled: boolean;
  readonly token: OcrJobToken;
}
