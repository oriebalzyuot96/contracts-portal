import type { OcrImage } from './ocr-image.model';
import type { OcrOptions } from './ocr-options.model';
import type { OcrJobToken } from './ocr-job-token.model';
import type { OcrProgressListener } from '../types/ocr-progress-listener.types';
import type { OcrPageResult } from './ocr-page-result.model';

/** Reads one page image. Implemented by a worker client and by the in-thread fallback. */
export interface OcrRunner {
  recognize(image: OcrImage, options: OcrOptions, token: OcrJobToken, progress?: OcrProgressListener): Promise<OcrPageResult>;
  /** Frees networks and worker memory; the next call loads them again. */
  release(): void;
}
