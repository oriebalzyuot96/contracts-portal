import { OcrTensor } from '../models/ocr-tensor.model';
import { OcrTensorData } from '../types/ocr-tensor-data.types';
import { floatTensor, normalizeAxis, sameTypeTensor, stridesOf, tensorSize } from '../utils/ocr-tensor.util';
import type { OcrBinaryOp } from '../types/ocr-binary-op.types';

function broadcastDims(a: readonly number[], b: readonly number[]): number[] {
  const rank = Math.max(a.length, b.length);
  const dims = new Array<number>(rank);
  for (let i = 0; i < rank; i++) {
    const da = a[a.length - rank + i] ?? 1;
    const db = b[b.length - rank + i] ?? 1;
    dims[i] = Math.max(da, db);
  }
  return dims;
}

function sameDims(a: readonly number[], b: readonly number[]): boolean {
  return a.length === b.length && a.every((dim, i) => dim === b[i]);
}

/** Per-axis strides once aligned to the output rank, with broadcast (size 1) axes given stride 0. */
function alignedStrides(dims: readonly number[], rank: number): number[] {
  const own = stridesOf(dims);
  const aligned = new Array<number>(rank).fill(0);
  for (let i = 0; i < dims.length; i++) {
    aligned[rank - dims.length + i] = dims[i] === 1 ? 0 : own[i];
  }
  return aligned;
}

/** One run of results; the operation is chosen outside the loops so each loop stays monomorphic. */
function combineRun(
  op: OcrBinaryOp,
  x: OcrTensorData,
  xi: number,
  xStep: number,
  y: OcrTensorData,
  yi: number,
  yStep: number,
  out: OcrTensorData,
  oi: number,
  count: number
): void {
  if (op === 'add') {
    for (let i = 0; i < count; i++) {
      out[oi + i] = x[xi + i * xStep] + y[yi + i * yStep];
    }
  } else if (op === 'mul') {
    for (let i = 0; i < count; i++) {
      out[oi + i] = x[xi + i * xStep] * y[yi + i * yStep];
    }
  } else if (op === 'sub') {
    for (let i = 0; i < count; i++) {
      out[oi + i] = x[xi + i * xStep] - y[yi + i * yStep];
    }
  } else if (op === 'div') {
    for (let i = 0; i < count; i++) {
      out[oi + i] = x[xi + i * xStep] / y[yi + i * yStep];
    }
  } else {
    for (let i = 0; i < count; i++) {
      out[oi + i] = Math.pow(x[xi + i * xStep], y[yi + i * yStep]);
    }
  }
}

/**
 * Broadcasting element-wise operation. The reuse buffer may be one of the operands' own buffers
 * when the caller knows nothing else reads it; it is used only if it has the output size.
 */
export function binary(a: OcrTensor, b: OcrTensor, op: OcrBinaryOp, reuse: OcrTensorData | null = null): OcrTensor {
  const isInt = a.isInt && b.isInt;
  const dims = sameDims(a.dims, b.dims) ? a.dims.slice() : broadcastDims(a.dims, b.dims);
  const size = tensorSize(dims);
  const out = reuse && reuse.length === size ? reuse : isInt ? new Float64Array(size) : new Float32Array(size);
  const x = a.data;
  const y = b.data;
  if (x.length === size && y.length === size) {
    combineRun(op, x, 0, 1, y, 0, 1, out, 0, size);
  } else if (y.length === 1) {
    combineRun(op, x, 0, 1, y, 0, 0, out, 0, size);
  } else if (x.length === 1) {
    combineRun(op, x, 0, 0, y, 0, 1, out, 0, size);
  } else {
    const rank = dims.length;
    const stepsA = alignedStrides(a.dims, rank);
    const stepsB = alignedStrides(b.dims, rank);
    const fixedA = stepsA[rank - 1] === 0;
    const fixedB = stepsB[rank - 1] === 0;
    let innerAxes = 1;
    while (
      innerAxes < rank &&
      (stepsA[rank - innerAxes - 1] === 0) === fixedA &&
      (stepsB[rank - innerAxes - 1] === 0) === fixedB
    ) {
      innerAxes++;
    }
    const firstInner = rank - innerAxes;
    const inner = tensorSize(dims.slice(firstInner));
    const innerA = fixedA ? 0 : 1;
    const innerB = fixedB ? 0 : 1;
    const index = new Array<number>(rank).fill(0);
    for (let start = 0; start < size; start += inner) {
      let ia = 0;
      let ib = 0;
      for (let axis = 0; axis < firstInner; axis++) {
        ia += index[axis] * stepsA[axis];
        ib += index[axis] * stepsB[axis];
      }
      combineRun(op, x, ia, innerA, y, ib, innerB, out, start, inner);
      for (let axis = firstInner - 1; axis >= 0; axis--) {
        if (++index[axis] < dims[axis]) {
          break;
        }
        index[axis] = 0;
      }
    }
  }
  return { dims, data: out, isInt };
}

export function unary(x: OcrTensor, fn: (value: number) => number): OcrTensor {
  const result = sameTypeTensor(x, x.dims.slice());
  for (let i = 0; i < x.data.length; i++) {
    result.data[i] = fn(x.data[i]);
  }
  return result;
}

export function batchNorm(x: OcrTensor, scale: OcrTensor, bias: OcrTensor, mean: OcrTensor, variance: OcrTensor, epsilon: number): OcrTensor {
  const channels = x.dims[1];
  const plane = x.data.length / (x.dims[0] * channels);
  const result = floatTensor(x.dims.slice());
  for (let n = 0; n < x.dims[0]; n++) {
    for (let c = 0; c < channels; c++) {
      const factor = scale.data[c] / Math.sqrt(variance.data[c] + epsilon);
      const shift = bias.data[c] - mean.data[c] * factor;
      const start = (n * channels + c) * plane;
      for (let i = start; i < start + plane; i++) {
        result.data[i] = x.data[i] * factor + shift;
      }
    }
  }
  return result;
}

export function matMul(a: OcrTensor, b: OcrTensor): OcrTensor {
  const rows = a.dims[a.dims.length - 2];
  const inner = a.dims[a.dims.length - 1];
  const columns = b.dims[b.dims.length - 1];
  const batchDims = a.dims.slice(0, -2);
  const batch = tensorSize(batchDims);
  const bBatch = tensorSize(b.dims.slice(0, -2));
  const result = floatTensor([...batchDims, rows, columns]);
  const out = result.data as Float32Array;
  const x = a.data;
  const y = b.data;
  for (let n = 0; n < batch; n++) {
    const xBase = n * rows * inner;
    const yBase = (bBatch === 1 ? 0 : n) * inner * columns;
    const oBase = n * rows * columns;
    for (let r = 0; r < rows; r++) {
      const o = oBase + r * columns;
      for (let k = 0; k < inner; k++) {
        const value = x[xBase + r * inner + k];
        const yRow = yBase + k * columns;
        for (let c = 0; c < columns; c++) {
          out[o + c] += value * y[yRow + c];
        }
      }
    }
  }
  return result;
}

export function transpose(x: OcrTensor, perm: number[]): OcrTensor {
  const rank = x.dims.length;
  const dims = perm.map((axis) => x.dims[axis]);
  const result = sameTypeTensor(x, dims);
  const sourceStrides = stridesOf(x.dims);
  const steps = perm.map((axis) => sourceStrides[axis]);
  const index = new Array<number>(rank).fill(0);
  const inner = dims[rank - 1];
  const innerStep = steps[rank - 1];
  for (let start = 0; start < result.data.length; start += inner) {
    let source = 0;
    for (let axis = 0; axis < rank - 1; axis++) {
      source += index[axis] * steps[axis];
    }
    for (let i = 0; i < inner; i++) {
      result.data[start + i] = x.data[source + i * innerStep];
    }
    for (let axis = rank - 2; axis >= 0; axis--) {
      if (++index[axis] < dims[axis]) {
        break;
      }
      index[axis] = 0;
    }
  }
  return result;
}

export function concat(tensors: OcrTensor[], axisInput: number): OcrTensor {
  const first = tensors[0];
  const axis = normalizeAxis(axisInput, first.dims.length);
  const dims = first.dims.slice();
  dims[axis] = tensors.reduce((sum, tensor) => sum + tensor.dims[axis], 0);
  const result = sameTypeTensor(first, dims);
  const outer = tensorSize(dims.slice(0, axis));
  const tail = tensorSize(dims.slice(axis + 1));
  let offset = 0;
  for (let o = 0; o < outer; o++) {
    for (const tensor of tensors) {
      const chunk = tensor.dims[axis] * tail;
      result.data.set(tensor.data.subarray(o * chunk, (o + 1) * chunk), offset);
      offset += chunk;
    }
  }
  return result;
}

export function slice(x: OcrTensor, starts: number[], ends: number[], axes: number[]): OcrTensor {
  const rank = x.dims.length;
  const from = new Array<number>(rank).fill(0);
  const dims = x.dims.slice();
  axes.forEach((axisInput, i) => {
    const axis = normalizeAxis(axisInput, rank);
    const size = x.dims[axis];
    const start = Math.min(size, Math.max(0, starts[i] < 0 ? starts[i] + size : starts[i]));
    const end = Math.min(size, Math.max(0, ends[i] < 0 ? ends[i] + size : ends[i]));
    from[axis] = start;
    dims[axis] = Math.max(0, end - start);
  });
  const result = sameTypeTensor(x, dims);
  if (result.data.length === 0) {
    return result;
  }
  const strides = stridesOf(x.dims);
  const index = new Array<number>(rank).fill(0);
  const inner = dims[rank - 1];
  for (let start = 0; start < result.data.length; start += inner) {
    let source = from[rank - 1];
    for (let axis = 0; axis < rank - 1; axis++) {
      source += (index[axis] + from[axis]) * strides[axis];
    }
    result.data.set(x.data.subarray(source, source + inner), start);
    for (let axis = rank - 2; axis >= 0; axis--) {
      if (++index[axis] < dims[axis]) {
        break;
      }
      index[axis] = 0;
    }
  }
  return result;
}

export function reduceMean(x: OcrTensor, axes: number[], keepDims: boolean): OcrTensor {
  let current = x;
  const sorted = axes.map((axis) => normalizeAxis(axis, x.dims.length)).sort((a, b) => b - a);
  for (const axis of sorted) {
    const dims = current.dims.slice();
    const count = dims[axis];
    const outer = tensorSize(dims.slice(0, axis));
    const tail = tensorSize(dims.slice(axis + 1));
    dims[axis] = 1;
    const next = floatTensor(dims);
    for (let o = 0; o < outer; o++) {
      for (let k = 0; k < count; k++) {
        const source = (o * count + k) * tail;
        const target = o * tail;
        for (let t = 0; t < tail; t++) {
          next.data[target + t] += current.data[source + t];
        }
      }
    }
    for (let i = 0; i < next.data.length; i++) {
      next.data[i] /= count;
    }
    current = next;
  }
  if (keepDims) {
    return current;
  }
  const squeezed = current.dims.filter((_, axis) => !sorted.includes(axis));
  return { dims: squeezed, data: current.data, isInt: false };
}

export function softmaxLastAxis(x: OcrTensor): OcrTensor {
  const width = x.dims[x.dims.length - 1];
  const result = floatTensor(x.dims.slice());
  for (let start = 0; start < x.data.length; start += width) {
    let max = -Infinity;
    for (let i = 0; i < width; i++) {
      max = Math.max(max, x.data[start + i]);
    }
    let sum = 0;
    for (let i = 0; i < width; i++) {
      const value = Math.exp(x.data[start + i] - max);
      result.data[start + i] = value;
      sum += value;
    }
    for (let i = 0; i < width; i++) {
      result.data[start + i] /= sum;
    }
  }
  return result;
}

export function reshape(x: OcrTensor, shape: ArrayLike<number>): OcrTensor {
  const dims = Array.from(shape, (dim, i) => (dim === 0 ? x.dims[i] : dim));
  const unknown = dims.indexOf(-1);
  if (unknown >= 0) {
    const known = dims.reduce((product, dim) => (dim === -1 ? product : product * dim), 1);
    dims[unknown] = known === 0 ? 0 : x.data.length / known;
  }
  return { dims, data: x.data, isInt: x.isInt };
}

export function squeeze(x: OcrTensor, axes: number[] | null): OcrTensor {
  const normalized = axes?.map((axis) => normalizeAxis(axis, x.dims.length));
  const dims = x.dims.filter((dim, axis) => (normalized ? !normalized.includes(axis) : dim !== 1));
  return { dims, data: x.data, isInt: x.isInt };
}

export function unsqueeze(x: OcrTensor, axes: number[]): OcrTensor {
  const rank = x.dims.length + axes.length;
  const normalized = axes.map((axis) => normalizeAxis(axis, rank));
  const dims: number[] = [];
  let source = 0;
  for (let axis = 0; axis < rank; axis++) {
    dims.push(normalized.includes(axis) ? 1 : x.dims[source++]);
  }
  return { dims, data: x.data, isInt: x.isInt };
}
