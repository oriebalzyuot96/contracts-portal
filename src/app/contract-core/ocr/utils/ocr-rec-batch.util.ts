import type { OcrTensor } from '../models/ocr-tensor.model';
import { floatTensor } from './ocr-tensor.util';

/** Stacks `[1,C,H,W]` crops that share C,H,W into `[N,C,H,W]`. */
export function stackRecTensors(tensors: readonly OcrTensor[]): OcrTensor {
  const [batch, channels, height, width] = tensors[0].dims;
  if (batch !== 1) throw new Error('rec crop must be batch 1');
  const plane = channels * height * width;
  const data = new Float32Array(tensors.length * plane);
  tensors.forEach((tensor, index) => {
    if (tensor.dims[1] !== channels || tensor.dims[2] !== height || tensor.dims[3] !== width) {
      throw new Error('rec crops differ in shape');
    }
    data.set(tensor.data as Float32Array, index * plane);
  });
  return floatTensor([tensors.length, channels, height, width], data);
}

/** One `[1,T,C]` view of a `[N,T,C]` recogniser output. */
export function sliceRecOutput(output: OcrTensor, index: number): OcrTensor | null {
  if (output.dims.length < 3 || output.dims[0] <= index) return null;
  const frames = output.dims[1];
  const classes = output.dims[2];
  const stride = frames * classes;
  const start = index * stride;
  const data = output.data as Float32Array;
  if (start + stride > data.length) return null;
  return { dims: [1, frames, classes], data: data.subarray(start, start + stride), isInt: false };
}