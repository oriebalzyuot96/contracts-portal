import type { OcrProgressListener } from '../types/ocr-progress-listener.types';

export interface OcrRunControl {
  readonly isCancelled: () => boolean;
  /** Lets the host breathe between lines (a macrotask hop on the main thread, nothing in a worker). */
  readonly yieldToHost?: () => Promise<void>;
  readonly progress?: OcrProgressListener;
}
