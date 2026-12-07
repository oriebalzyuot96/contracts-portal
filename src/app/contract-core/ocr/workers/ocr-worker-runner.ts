import { OcrJobToken } from '../models/ocr-job-token.model';
import { OcrRunner } from '../models/ocr-runner.model';
import { OcrCancelledError } from '../errors/ocr-cancelled.error';
import { OcrImage } from '../models/ocr-image.model';
import { OcrOptions } from '../models/ocr-options.model';
import { OcrPageResult } from '../models/ocr-page-result.model';
import { OcrProgressListener } from '../types/ocr-progress-listener.types';
import { OcrWorkerRequest } from '../types/ocr-worker-request.types';
import { OcrWorkerResponse } from '../types/ocr-worker-response.types';
import type { PendingCall } from '../models/pending-call.model';
import { CANCEL_POLL_MS } from '../constants/ocr-worker-runner.constants';

/** Talks to the OCR worker: soft cancel through a message, hard stop through `release`. */
export class OcrWorkerRunner implements OcrRunner {
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly pending = new Map<number, PendingCall>();

  constructor(
    private readonly createWorker: () => Worker,
    private readonly assetBase: string
  ) {}

  recognize(image: OcrImage, options: OcrOptions, token: OcrJobToken, progress?: OcrProgressListener): Promise<OcrPageResult> {
    const worker = (this.worker ??= this.start());
    const id = this.nextId++;
    const source = image.data;
    const pixels = (source.buffer as ArrayBuffer).slice(source.byteOffset, source.byteOffset + source.byteLength);
    return new Promise<OcrPageResult>((resolve, reject) => {
      this.pending.set(id, { resolve, reject, progress });
      const request: OcrWorkerRequest = {
        kind: 'recognize',
        id,
        image: { width: image.width, height: image.height, pixels },
        options,
        assetBase: this.assetBase,
      };
      worker.postMessage(request, [pixels]);
      this.watchCancel(worker, id, token);
    });
  }

  release(): void {
    this.worker?.terminate();
    this.worker = null;
    this.pending.forEach((call) => call.reject(new OcrCancelledError()));
    this.pending.clear();
  }

  private watchCancel(worker: Worker, id: number, token: OcrJobToken): void {
    const interval = setInterval(() => {
      if (!this.pending.has(id)) {
        clearInterval(interval);
      } else if (token.isCancelled()) {
        clearInterval(interval);
        const cancel: OcrWorkerRequest = { kind: 'cancel', id };
        worker.postMessage(cancel);
      }
    }, CANCEL_POLL_MS);
  }

  private start(): Worker {
    const worker = this.createWorker();
    worker.onmessage = (event: MessageEvent<OcrWorkerResponse>) => this.handle(event.data);
    worker.onerror = (event) => {
      const failure = new Error(event.message || 'OCR worker failed');
      this.pending.forEach((call) => call.reject(failure));
      this.pending.clear();
      this.worker = null;
    };
    return worker;
  }

  private handle(message: OcrWorkerResponse): void {
    const call = this.pending.get(message.id);
    if (!call) {
      return;
    }
    if (message.kind === 'progress') {
      call.progress?.(message.done, message.total);
      return;
    }
    this.pending.delete(message.id);
    if (message.kind === 'result') {
      call.resolve(message.result);
    } else {
      call.reject(message.cancelled ? new OcrCancelledError() : new Error(message.message));
    }
  }
}
