import { OcrCancelledError } from '../errors/ocr-cancelled.error';
import type { OcrJobToken } from '../models/ocr-job-token.model';
import type { QueuedJob } from '../models/queued-job.model';
import type { OcrJobHandle } from '../models/ocr-job-handle.model';

/**
 * Runs jobs strictly one after another (concurrency 1), so only one page is ever in memory.
 * A queued job that is cancelled never starts; a running one is told through its token.
 */
export class OcrJobQueue {
  private tail: Promise<unknown> = Promise.resolve();
  private readonly live = new Set<QueuedJob>();

  get size(): number {
    return this.live.size;
  }

  enqueue<T>(run: (token: OcrJobToken) => Promise<T>): OcrJobHandle<T> {
    const job: QueuedJob = { cancelled: false, token: { isCancelled: () => job.cancelled } };
    this.live.add(job);
    const result = this.tail.then(async () => {
      if (job.cancelled) {
        throw new OcrCancelledError();
      }
      return run(job.token);
    });
    this.tail = result.then(
      () => undefined,
      () => undefined
    );
    void result.then(
      () => this.live.delete(job),
      () => this.live.delete(job)
    );
    return {
      result,
      cancel: () => {
        job.cancelled = true;
      },
    };
  }

  cancelAll(): void {
    this.live.forEach((job) => (job.cancelled = true));
  }
}
