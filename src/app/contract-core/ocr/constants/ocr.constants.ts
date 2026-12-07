import type { OcrBatchProgress } from '../models/ocr-batch-progress.model';
import { OcrBatchStage } from '../enums/ocr-batch-stage.enum';

export const IDLE: OcrBatchProgress = { stage: OcrBatchStage.Idle, done: 0, total: 0, page: null, linesDone: 0, linesTotal: 0 };
