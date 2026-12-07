import type { OcrBatchProgress } from '../../../ocr/models/ocr-batch-progress.model';

/** How far a reading is, in whole percent, counting the lines read on the page being read so one picture does not sit at 0 until it ends. */
export function ocrProgressPercent(progress: OcrBatchProgress): number {
  const { done, total, page, linesDone, linesTotal } = progress;
  if (total <= 0) return 0;
  const onPage = page !== null && linesTotal > 0 ? Math.min(linesDone / linesTotal, 1) : 0;
  return Math.round((Math.min(done + onPage, total) / total) * 100);
}
