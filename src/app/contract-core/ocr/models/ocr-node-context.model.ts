import { OcrSimdKernel } from '../engine/ocr-simd-kernel';

export interface OcrNodeContext {
  readonly kernel: OcrSimdKernel | null;
  /** Per input: true when the node is the last reader of that tensor and may overwrite its buffer. */
  readonly owned: boolean[];
  /** Per input: true when the tensor is a model constant (safe to pack once and keep). */
  readonly constant: boolean[];
}
