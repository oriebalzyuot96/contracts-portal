import type { OcrTensorData } from '../types/ocr-tensor-data.types';

/** Float tensors hold Float32Array; integer tensors (shapes, axes, indices) hold Float64Array. */
export interface OcrTensor {
  readonly dims: number[];
  readonly data: OcrTensorData;
  readonly isInt: boolean;
}
