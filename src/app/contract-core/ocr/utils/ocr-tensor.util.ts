import type { OcrTensor } from '../models/ocr-tensor.model';

export function tensorSize(dims: readonly number[]): number {
  let size = 1;
  for (const dim of dims) {
    size *= dim;
  }
  return size;
}

export function floatTensor(dims: number[], data?: Float32Array): OcrTensor {
  return { dims, data: data ?? new Float32Array(tensorSize(dims)), isInt: false };
}

export function intTensor(dims: number[], values: ArrayLike<number>): OcrTensor {
  return { dims, data: Float64Array.from(values), isInt: true };
}

export function sameTypeTensor(like: OcrTensor, dims: number[]): OcrTensor {
  const size = tensorSize(dims);
  return { dims, data: like.isInt ? new Float64Array(size) : new Float32Array(size), isInt: like.isInt };
}

export function normalizeAxis(axis: number, rank: number): number {
  return axis < 0 ? axis + rank : axis;
}

export function stridesOf(dims: readonly number[]): number[] {
  const strides = new Array<number>(dims.length);
  let step = 1;
  for (let i = dims.length - 1; i >= 0; i--) {
    strides[i] = step;
    step *= dims[i];
  }
  return strides;
}
