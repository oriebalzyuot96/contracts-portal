import { ocrError } from '../constants/ocr-product.constants';
import { OcrGraphNode } from '../models/ocr-graph-node.model';
import { averagePool2d, conv2d, conv2dSimd, convTranspose2d, globalAveragePool, resizeNearest } from './ocr-ops-conv';
import { OcrBinaryOp } from '../types/ocr-binary-op.types';
import { batchNorm, binary, concat, matMul, reduceMean, reshape, slice, softmaxLastAxis, squeeze, transpose, unsqueeze } from './ocr-ops-math';
import { convTransposeSimd, depthwiseSimd, matMulSimd, pointwiseSimd } from './ocr-ops-simd';
import { OcrSimdKernel } from './ocr-simd-kernel';
import { OcrTensor } from '../models/ocr-tensor.model';
import { OcrTensorData } from '../types/ocr-tensor-data.types';
import { floatTensor, intTensor } from '../utils/ocr-tensor.util';
import type { OcrNodeInputs } from '../types/ocr-node-inputs.types';
import type { Attributes } from '../types/attributes.types';
import type { OcrNodeContext } from '../models/ocr-node-context.model';
import { PLAIN_CONTEXT } from '../constants/ocr-node-runner.constants';

function ints(attributes: Attributes, name: string, fallback: number[]): number[] {
  const value = attributes[name];
  return Array.isArray(value) ? value : fallback;
}

function num(attributes: Attributes, name: string, fallback: number): number {
  const value = attributes[name];
  return typeof value === 'number' ? value : fallback;
}

function required(inputs: OcrNodeInputs, index: number): OcrTensor {
  const tensor = inputs[index];
  if (!tensor) {
    throw new Error(ocrError(`weight graph: missing input ${index}`));
  }
  return tensor;
}

function arithmetic(inputs: OcrNodeInputs, op: OcrBinaryOp, context: OcrNodeContext): OcrTensor {
  const a = required(inputs, 0);
  const b = required(inputs, 1);
  let reuse: OcrTensorData | null = null;
  if (context.owned[0] && a.data.length >= b.data.length) {
    reuse = a.data;
  } else if (context.owned[1] && (op === 'add' || op === 'mul') && b.data.length >= a.data.length) {
    reuse = b.data;
  }
  return binary(a, b, op, reuse);
}

function mapFloats(x: OcrTensor, owned: boolean, fn: (value: number) => number): OcrTensor {
  const out = owned ? (x.data as Float32Array) : new Float32Array(x.data.length);
  const data = x.data;
  for (let i = 0; i < data.length; i++) {
    out[i] = fn(data[i]);
  }
  return floatTensor(x.dims.slice(), out);
}

/** HardSigmoid, or HardSwish (the gate multiplied by its own input) when `timesInput` is set. */
function hardSigmoid(x: OcrTensor, owned: boolean, alpha: number, beta: number, timesInput: boolean): OcrTensor {
  const out = owned ? (x.data as Float32Array) : new Float32Array(x.data.length);
  const data = x.data;
  if (timesInput) {
    for (let i = 0; i < data.length; i++) {
      const value = data[i];
      const gate = alpha * value + beta;
      out[i] = gate <= 0 ? 0 : gate >= 1 ? value : value * gate;
    }
  } else {
    for (let i = 0; i < data.length; i++) {
      const gate = alpha * data[i] + beta;
      out[i] = gate <= 0 ? 0 : gate >= 1 ? 1 : gate;
    }
  }
  return floatTensor(x.dims.slice(), out);
}

function relu(x: OcrTensor, owned: boolean): OcrTensor {
  const out = owned ? (x.data as Float32Array) : new Float32Array(x.data.length);
  const data = x.data;
  for (let i = 0; i < data.length; i++) {
    const value = data[i];
    out[i] = value > 0 ? value : 0;
  }
  return floatTensor(x.dims.slice(), out);
}

function convOptions(attributes: Attributes) {
  return {
    strides: ints(attributes, 'strides', [1, 1]),
    pads: ints(attributes, 'pads', [0, 0, 0, 0]),
    dilations: ints(attributes, 'dilations', [1, 1]),
    group: num(attributes, 'group', 1),
  };
}

function convolution(inputs: OcrNodeInputs, attributes: Attributes, kernel: OcrSimdKernel | null): OcrTensor {
  const options = convOptions(attributes);
  const x = required(inputs, 0);
  const weights = required(inputs, 1);
  const bias = inputs[2] ?? null;
  const pointwise =
    options.group === 1 &&
    weights.dims[2] === 1 &&
    weights.dims[3] === 1 &&
    options.strides.every((step) => step === 1) &&
    options.pads.every((pad) => pad === 0);
  if (kernel && pointwise) {
    return pointwiseSimd(x, weights, bias, kernel);
  }
  if (kernel && options.group === 1 && weights.dims[0] >= 8) {
    return conv2dSimd(x, weights, bias, options, kernel);
  }
  const unitSteps = options.strides.every((step) => step === 1) && options.dilations.every((step) => step === 1);
  if (kernel && unitSteps && options.group === x.dims[1] && weights.dims[1] === 1 && weights.dims[0] === x.dims[1]) {
    return depthwiseSimd(x, weights, bias, options, kernel);
  }
  return conv2d(x, weights, bias, options);
}

function transposedConvolution(inputs: OcrNodeInputs, attributes: Attributes, kernel: OcrSimdKernel | null): OcrTensor {
  const options = convOptions(attributes);
  const weights = required(inputs, 1);
  const blockwise =
    options.group === 1 &&
    options.pads.every((pad) => pad === 0) &&
    options.strides[0] === weights.dims[2] &&
    options.strides[1] === weights.dims[3];
  if (kernel && blockwise) {
    return convTransposeSimd(required(inputs, 0), weights, inputs[2] ?? null, kernel);
  }
  return convTranspose2d(required(inputs, 0), weights, inputs[2] ?? null, options);
}

function resize(inputs: OcrNodeInputs): OcrTensor {
  const x = required(inputs, 0);
  const sizes = inputs[3];
  if (sizes && sizes.data.length === 4) {
    return resizeNearest(x, sizes.data[2], sizes.data[3]);
  }
  const scales = inputs[2] ?? inputs[1];
  if (!scales || scales.data.length !== 4) {
    throw new Error(ocrError('weight graph: Resize needs scales or sizes'));
  }
  return resizeNearest(x, Math.floor(x.dims[2] * scales.data[2]), Math.floor(x.dims[3] * scales.data[3]));
}

export function runOcrNode(node: OcrGraphNode, inputs: OcrNodeInputs, context: OcrNodeContext = PLAIN_CONTEXT): OcrTensor {
  const a = node.attributes;
  const owned = context.owned[0] === true;
  switch (node.op) {
    case 'Conv':
      return convolution(inputs, a, context.kernel);
    case 'ConvTranspose':
      return transposedConvolution(inputs, a, context.kernel);
    case 'Add':
      return arithmetic(inputs, 'add', context);
    case 'Mul':
      return arithmetic(inputs, 'mul', context);
    case 'Sub':
      return arithmetic(inputs, 'sub', context);
    case 'Div':
      return arithmetic(inputs, 'div', context);
    case 'Pow':
      return arithmetic(inputs, 'pow', context);
    case 'Sqrt':
      return mapFloats(required(inputs, 0), owned, Math.sqrt);
    case 'Sigmoid':
      return mapFloats(required(inputs, 0), owned, (x) => 1 / (1 + Math.exp(-x)));
    case 'Relu':
      return relu(required(inputs, 0), owned);
    case 'HardSigmoid':
      return hardSigmoid(required(inputs, 0), owned, num(a, 'alpha', 0.2), num(a, 'beta', 0.5), false);
    case 'HardSwish':
      return hardSigmoid(required(inputs, 0), owned, num(a, 'alpha', 0.2), num(a, 'beta', 0.5), true);
    case 'Identity':
      return required(inputs, 0);
    case 'BatchNormalization':
      return batchNorm(
        required(inputs, 0),
        required(inputs, 1),
        required(inputs, 2),
        required(inputs, 3),
        required(inputs, 4),
        num(a, 'epsilon', 1e-5)
      );
    case 'GlobalAveragePool':
      return globalAveragePool(required(inputs, 0));
    case 'AveragePool':
      return averagePool2d(
        required(inputs, 0),
        ints(a, 'kernel_shape', [1, 1]),
        ints(a, 'strides', [1, 1]),
        ints(a, 'pads', [0, 0, 0, 0]),
        num(a, 'count_include_pad', 0) === 1
      );
    case 'Resize':
    case 'Upsample':
      return resize(inputs);
    case 'MatMul':
      return context.kernel
        ? matMulSimd(required(inputs, 0), required(inputs, 1), context.constant[1] === true, context.kernel)
        : matMul(required(inputs, 0), required(inputs, 1));
    case 'Transpose':
      return transpose(required(inputs, 0), ints(a, 'perm', []));
    case 'Concat':
      return concat(
        inputs.filter((tensor): tensor is OcrTensor => !!tensor),
        num(a, 'axis', 1)
      );
    case 'Slice':
      return slice(required(inputs, 0), ints(a, 'starts', []), ints(a, 'ends', []), ints(a, 'axes', []));
    case 'ReduceMean':
      return reduceMean(required(inputs, 0), ints(a, 'axes', []), num(a, 'keepdims', 1) === 1);
    case 'Softmax':
      return softmaxLastAxis(required(inputs, 0));
    case 'Reshape':
      return reshape(required(inputs, 0), required(inputs, 1).data);
    case 'Squeeze':
      return squeeze(required(inputs, 0), Array.isArray(a['axes']) ? a['axes'] : null);
    case 'Unsqueeze':
      return unsqueeze(required(inputs, 0), ints(a, 'axes', []));
    case 'Shape':
      return intTensor([required(inputs, 0).dims.length], required(inputs, 0).dims);
    case 'Constant':
      return a['value'] as OcrTensor;
    default:
      throw new Error(ocrError(`weight graph: unsupported operation ${node.op}`));
  }
}
