import type { OcrPageResult } from './ocr-page-result.model';
import type { OcrProgressListener } from '../types/ocr-progress-listener.types';

export interface PendingCall {
  readonly resolve: (result: OcrPageResult) => void;
  readonly reject: (error: Error) => void;
  readonly progress?: OcrProgressListener;
}
