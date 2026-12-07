import type { OcrModelRecord } from './ocr-model-record.model';

export interface OcrModelBundleInfo {
  readonly id: string;
  readonly publisher: string;
  readonly runtime: string;
}

export interface OcrModelManifest {
  readonly version: number;
  readonly product?: string;
  readonly bundle?: OcrModelBundleInfo;
  readonly licence: string;
  readonly note?: string;
  readonly models: readonly OcrModelRecord[];
}
