import type { OcrImage } from './ocr-image.model';
import type { OcrOptions } from './ocr-options.model';
import type { OcrPageResult } from './ocr-page-result.model';
import type { OcrBatchProgress } from './ocr-batch-progress.model';

export interface OcrBatchRequest {
  readonly pages: readonly number[];
  /** Returns the page as pixels, or null to skip it (for example a page that already has text). */
  readonly render: (page: number) => Promise<OcrImage | null>;
  readonly options: OcrOptions;
  readonly onPage: (page: number, result: OcrPageResult) => Promise<void> | void;
  readonly onProgress?: (progress: OcrBatchProgress) => void;
}
