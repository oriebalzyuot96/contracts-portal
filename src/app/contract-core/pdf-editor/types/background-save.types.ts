import type { PdfOperation, PdfOperationResult } from '@contract-core/pdf-library';
import type { BackgroundJobKind } from '../enums/background-save-background-job-kind.enum';
import type { BackgroundJobState } from '../enums/background-save-background-job-state.enum';

/**
 * The PDF library's worker client, as far as background work needs it. The library's client
 * reports no progress and cancels only by being terminated; `onProgress` is here for the day it
 * does report, and is simply not called until then.
 */
export interface PdfWorkerPort {
  run(request: PdfOperation, onProgress?: (share: number) => void): Promise<PdfOperationResult>;
  terminate(): void;
}

/** Makes the clients work runs on: one over a Web Worker (null where there is none), one inline. */
export interface PdfWorkerPorts {
  worker(): PdfWorkerPort | null;
  inline(): PdfWorkerPort;
}

export interface BackgroundJob {
  readonly id: number;
  readonly kind: BackgroundJobKind;
  readonly state: BackgroundJobState;
  /** False when the work runs on the main thread (no workers here, or the worker failed). */
  readonly inWorker: boolean;
  /** 0 to 1 when the library reports it; null while it cannot say. */
  readonly progress: number | null;
  readonly startedAt: number;
}

/** What a document has to be for its whole-file work to leave the main thread. */
export interface BackgroundThresholds {
  readonly pages: number;
  readonly bytes: number;
}
