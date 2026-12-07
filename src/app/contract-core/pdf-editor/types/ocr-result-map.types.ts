import type { OcrPageResult } from '../../ocr/models/ocr-page-result.model';

/** Results held between reading and writing, by 0-based page. */
export type OcrResultMap = ReadonlyMap<number, OcrPageResult>;
