import { OcrConvOptions } from '../models/ocr-conv-options.model';
import { OcrSimdKernel } from './ocr-simd-kernel';
import { OcrTensor } from '../models/ocr-tensor.model';
import { floatTensor, tensorSize } from '../utils/ocr-tensor.util';

const pad4 = (value: number) => (value + 3) & ~3;

/** Stride-1 depthwise convolution: every kernel tap is a row-wise "out += weight * shifted input". */
export function depthwiseSimd(
  x: OcrTensor,
  w: OcrTensor,
  bias: OcrTensor | null,
  options: OcrConvOptions,
  kernel: OcrSimdKernel
): OcrTensor {
  const [batch, channels, inH, inW] = x.dims;
  const [, , kH, kW] = w.dims;
  const [padTop, padLeft, padBottom, padRight] = options.pads;
  const outH = inH + padTop + padBottom - kH + 1;
  const outW = inW + padLeft + padRight - kW + 1;
  const inSize = x.data.length;
  const outSize = batch * channels * outH * outW;
  const xPointer = kernel.scratch(inSize + outSize);
  const outPointer = xPointer + inSize * 4;
  const floats = kernel.floats;
  floats.set(x.data, xPointer >> 2);
  const outBase = outPointer >> 2;
  const outPlane = outH * outW;
  for (let plane = 0; plane < batch * channels; plane++) {
    const channel = plane % channels;
    const start = outBase + plane * outPlane;
    floats.fill(bias ? bias.data[channel] : 0, start, start + outPlane);
    const xPlane = xPointer + plane * inH * inW * 4;
    const oPlane = outPointer + plane * outPlane * 4;
    for (let ky = 0; ky < kH; ky++) {
      const firstOy = Math.max(0, padTop - ky);
      const lastOy = Math.min(outH - 1, inH - 1 + padTop - ky);
      for (let kx = 0; kx < kW; kx++) {
        const weight = w.data[(channel * kH + ky) * kW + kx];
        const firstOx = Math.max(0, padLeft - kx);
        const lastOx = Math.min(outW - 1, inW - 1 + padLeft - kx);
        const count = lastOx - firstOx + 1;
        if (weight === 0 || count <= 0) {
          continue;
        }
        const xShift = (firstOx + kx - padLeft) * 4;
        for (let oy = firstOy; oy <= lastOy; oy++) {
          const iy = oy + ky - padTop;
          kernel.axpy(xPlane + iy * inW * 4 + xShift, oPlane + (oy * outW + firstOx) * 4, count, weight);
        }
      }
    }
  }
  const out = kernel.floats.slice(outBase, outBase + outSize);
  return floatTensor([batch, channels, outH, outW], out);
}

/**
 * Transposed convolution whose stride equals its kernel (no overlap): each input position expands
 * to an independent block, which is a matrix product of the position's channels with the weights.
 */
export function convTransposeSimd(x: OcrTensor, w: OcrTensor, bias: OcrTensor | null, kernel: OcrSimdKernel): OcrTensor {
  const [batch, inChannels, inH, inW] = x.dims;
  const [, outChannels, kH, kW] = w.dims;
  const block = outChannels * kH * kW;
  let weights = kernel.findPacked(w.data);
  if (!weights) {
    const rows = new Float32Array(block * inChannels);
    for (let ic = 0; ic < inChannels; ic++) {
      for (let b = 0; b < block; b++) {
        rows[b * inChannels + ic] = w.data[ic * block + b];
      }
    }
    weights = kernel.packRows(w.data, rows, block, inChannels);
  }
  const width = weights.width;
  const inPlane = inH * inW;
  const outH = inH * kH;
  const outW = inW * kW;
  const result = floatTensor([batch, outChannels, outH, outW]);
  const chunkRows = Math.max(1, Math.floor((1 << 18) / Math.max(width, weights.rows)));
  const aPointer = kernel.scratch(chunkRows * (width + weights.rows));
  const cPointer = aPointer + chunkRows * width * 4;
  const aBase = aPointer >> 2;
  const cBase = cPointer >> 2;
  for (let n = 0; n < batch; n++) {
    for (let first = 0; first < inPlane; first += chunkRows) {
      const rows = Math.min(chunkRows, inPlane - first);
      const floats = kernel.floats;
      floats.fill(0, aBase, aBase + rows * width);
      floats.fill(0, cBase, cBase + rows * weights.rows);
      for (let ic = 0; ic < inChannels; ic++) {
        const source = (n * inChannels + ic) * inPlane + first;
        for (let row = 0; row < rows; row++) {
          floats[aBase + row * width + ic] = x.data[source + row];
        }
      }
      kernel.dotRows(aPointer, weights.pointer, cPointer, rows, weights.rows, width);
      for (let row = 0; row < rows; row++) {
        const iy = Math.floor((first + row) / inW);
        const ix = first + row - iy * inW;
        const sums = cBase + row * weights.rows;
        for (let oc = 0; oc < outChannels; oc++) {
          const offset = bias ? bias.data[oc] : 0;
          const plane = (n * outChannels + oc) * outH * outW;
          for (let ky = 0; ky < kH; ky++) {
            const target = plane + (iy * kH + ky) * outW + ix * kW;
            const from = sums + (oc * kH + ky) * kW;
            for (let kx = 0; kx < kW; kx++) {
              result.data[target + kx] = floats[from + kx] + offset;
            }
          }
        }
      }
    }
  }
  return result;
}

/** Matrix product with the right operand laid out column-wise so both sides are read as rows. */
export function matMulSimd(a: OcrTensor, b: OcrTensor, bIsConstant: boolean, kernel: OcrSimdKernel): OcrTensor {
  const rows = a.dims[a.dims.length - 2];
  const inner = a.dims[a.dims.length - 1];
  const columns = b.dims[b.dims.length - 1];
  const batchDims = a.dims.slice(0, -2);
  const batch = tensorSize(batchDims);
  const bBatch = tensorSize(b.dims.slice(0, -2));
  const width = pad4(inner);
  const paddedColumns = pad4(columns);
  const result = floatTensor([...batchDims, rows, columns]);

  const transposeInto = (target: Float32Array, base: number, bOffset: number) => {
    for (let k = 0; k < inner; k++) {
      const source = bOffset + k * columns;
      for (let c = 0; c < columns; c++) {
        target[base + c * width + k] = b.data[source + c];
      }
    }
  };

  let packedPointer = -1;
  if (bIsConstant && bBatch === 1) {
    let packed = kernel.findPacked(b.data);
    if (!packed) {
      const rowsOfB = new Float32Array(columns * width);
      transposeInto(rowsOfB, 0, 0);
      packed = kernel.packRows(b.data, rowsOfB, columns, width);
    }
    packedPointer = packed.pointer;
  }
  const aPointer = kernel.scratch(rows * width + paddedColumns * width + rows * paddedColumns);
  const bPointer = aPointer + rows * width * 4;
  const cPointer = bPointer + paddedColumns * width * 4;
  const aBase = aPointer >> 2;
  const cBase = cPointer >> 2;
  for (let n = 0; n < batch; n++) {
    const floats = kernel.floats;
    if (width === inner) {
      floats.set(a.data.subarray(n * rows * inner, (n + 1) * rows * inner), aBase);
    } else {
      floats.fill(0, aBase, aBase + rows * width);
      for (let r = 0; r < rows; r++) {
        floats.set(a.data.subarray((n * rows + r) * inner, (n * rows + r + 1) * inner), aBase + r * width);
      }
    }
    if (packedPointer < 0) {
      floats.fill(0, bPointer >> 2, (bPointer >> 2) + paddedColumns * width);
      transposeInto(floats, bPointer >> 2, (bBatch === 1 ? 0 : n) * inner * columns);
    }
    floats.fill(0, cBase, cBase + rows * paddedColumns);
    kernel.dotRows(aPointer, packedPointer < 0 ? bPointer : packedPointer, cPointer, rows, paddedColumns, width);
    const target = n * rows * columns;
    for (let r = 0; r < rows; r++) {
      result.data.set(floats.subarray(cBase + r * paddedColumns, cBase + r * paddedColumns + columns), target + r * columns);
    }
  }
  return result;
}

/** 1x1 stride-1 convolution: each output plane gathers four input planes per pass over it. */
export function pointwiseSimd(x: OcrTensor, w: OcrTensor, bias: OcrTensor | null, kernel: OcrSimdKernel): OcrTensor {
  const [batch, inChannels, inH, inW] = x.dims;
  const outChannels = w.dims[0];
  const plane = inH * inW;
  const inSize = inChannels * plane;
  const outSize = outChannels * plane;
  const xPointer = kernel.scratch(inSize + outSize);
  const outPointer = xPointer + inSize * 4;
  const result = floatTensor([batch, outChannels, inH, inW]);
  const stride = plane * 4;
  const groups = inChannels - (inChannels % 4);
  for (let n = 0; n < batch; n++) {
    const floats = kernel.floats;
    floats.set(x.data.subarray(n * inSize, (n + 1) * inSize), xPointer >> 2);
    for (let oc = 0; oc < outChannels; oc++) {
      const target = outPointer + oc * stride;
      const start = target >> 2;
      floats.fill(bias ? bias.data[oc] : 0, start, start + plane);
      const row = oc * inChannels;
      let ic = 0;
      for (; ic < groups; ic += 4) {
        kernel.axpy4(
          xPointer + ic * stride,
          target,
          plane,
          stride,
          w.data[row + ic],
          w.data[row + ic + 1],
          w.data[row + ic + 2],
          w.data[row + ic + 3]
        );
      }
      for (; ic < inChannels; ic++) {
        kernel.axpy(xPointer + ic * stride, target, plane, w.data[row + ic]);
      }
    }
    result.data.set(kernel.floats.subarray(outPointer >> 2, (outPointer >> 2) + outSize), n * outSize);
  }
  return result;
}
