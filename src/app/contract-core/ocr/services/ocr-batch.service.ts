import { OcrBatchStage } from '../enums/ocr-batch-stage.enum';
import { OcrJobQueue } from './ocr-job-queue.service';
import { OcrRunner } from '../models/ocr-runner.model';
import { OcrCancelledError } from '../errors/ocr-cancelled.error';
import type { OcrBatchRequest } from '../models/ocr-batch-request.model';
import type { OcrBatchSummary } from '../models/ocr-batch-summary.model';
import type { OcrBatchHandle } from '../models/ocr-batch-handle.model';

/**
 * Reads a list of pages in the background: render one, read it, hand the result over, drop the
 * pixels, then move to the next. At most one page image exists at any time.
 */
export class OcrBatch {
  constructor(
    private readonly queue: OcrJobQueue,
    private readonly runner: OcrRunner
  ) {}

  start(request: OcrBatchRequest): OcrBatchHandle {
    const control = { cancelled: false };
    const result = this.run(request, control);
    return {
      result,
      cancel: () => {
        control.cancelled = true;
        this.queue.cancelAll();
      },
    };
  }

  private async run(request: OcrBatchRequest, control: { cancelled: boolean }): Promise<OcrBatchSummary> {
    const total = request.pages.length;
    let recognised = 0;
    let skipped = 0;
    const report = (stage: OcrBatchStage, page: number | null, linesDone = 0, linesTotal = 0) =>
      request.onProgress?.({ stage, done: recognised + skipped, total, page, linesDone, linesTotal });
    try {
      for (const page of request.pages) {
        if (control.cancelled) {
          throw new OcrCancelledError();
        }
        report(OcrBatchStage.Working, page);
        const image = await request.render(page);
        if (!image) {
          skipped++;
          continue;
        }
        const handle = this.queue.enqueue((token) =>
          this.runner.recognize(image, request.options, token, (done, count) => report(OcrBatchStage.Working, page, done, count))
        );
        const pageResult = await handle.result;
        await request.onPage(page, pageResult);
        recognised++;
      }
      report(OcrBatchStage.Done, null);
      return { stage: OcrBatchStage.Done, recognised, skipped, error: null };
    } catch (error) {
      const cancelled = error instanceof OcrCancelledError;
      const stage = cancelled ? OcrBatchStage.Cancelled : OcrBatchStage.Failed;
      report(stage, null);
      return { stage, recognised, skipped, error: cancelled ? null : (error as Error) };
    }
  }
}
