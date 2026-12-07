import type { OcrPageResult } from '../models/ocr-page-result.model';

export type OcrWorkerResponse =
  | { readonly kind: 'progress'; readonly id: number; readonly done: number; readonly total: number }
  | { readonly kind: 'result'; readonly id: number; readonly result: OcrPageResult }
  | { readonly kind: 'error'; readonly id: number; readonly message: string; readonly cancelled: boolean };
