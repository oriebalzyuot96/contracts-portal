import { Injectable, OnDestroy, signal } from '@angular/core';
import { OcrBatch } from './ocr-batch.service';
import { OcrBatchHandle } from '../models/ocr-batch-handle.model';
import { OcrBatchProgress } from '../models/ocr-batch-progress.model';
import { OcrBatchRequest } from '../models/ocr-batch-request.model';
import { OcrBatchStage } from '../enums/ocr-batch-stage.enum';
import { OcrJobQueue } from './ocr-job-queue.service';
import { OcrRunner } from '../models/ocr-runner.model';
import { OcrWorkerRunner } from '../workers/ocr-worker-runner';
import { IDLE } from '../constants/ocr.constants';
import { ocrError, WEIGHT_BUNDLE_ASSET_PATH } from '../constants/ocr-product.constants';

/** Digital Contracts OCR — shared entry for PDF and Word editors (worker + bundled weights). */
@Injectable({ providedIn: 'root' })
export class OcrService implements OnDestroy {
  private readonly queue = new OcrJobQueue();
  private runner: OcrRunner | null = null;
  private active: OcrBatchHandle | null = null;

  readonly progress = signal<OcrBatchProgress>(IDLE);

  get busy(): boolean {
    return this.progress().stage === OcrBatchStage.Working;
  }

  start(request: OcrBatchRequest): OcrBatchHandle {
    if (this.busy) {
      throw new Error(ocrError('a read is already in progress'));
    }
    const runner = this.ensureRunner();
    const handle = new OcrBatch(this.queue, runner).start({
      ...request,
      onProgress: (progress) => {
        this.progress.set(progress);
        request.onProgress?.(progress);
      },
    });
    this.active = handle;
    void handle.result.then(() => (this.active = null));
    return handle;
  }

  cancel(): void {
    this.active?.cancel();
  }

  reset(): void {
    this.progress.set(IDLE);
  }

  /** Frees the worker, the networks and their memory. */
  release(): void {
    this.cancel();
    this.runner?.release();
    this.runner = null;
  }

  ngOnDestroy(): void {
    this.release();
  }

  private ensureRunner(): OcrRunner {
    this.runner ??= new OcrWorkerRunner(
      () => new Worker(new URL('../workers/ocr.worker', import.meta.url), { type: 'module' }),
      new URL(WEIGHT_BUNDLE_ASSET_PATH, document.baseURI).href
    );
    return this.runner;
  }
}
