import { ocrError } from '../constants/ocr-product.constants';
import { OcrTensor } from '../models/ocr-tensor.model';
import { tensorSize } from '../utils/ocr-tensor.util';
import type { OcrAttribute } from '../types/ocr-attribute.types';
import type { OcrGraphNode } from '../models/ocr-graph-node.model';
import type { OcrGraph } from '../models/ocr-graph.model';
import type { ProtoField } from '../models/proto-field.model';
import { WIRE_VARINT, WIRE_FIXED64, WIRE_BYTES, WIRE_FIXED32, TYPE_FLOAT, TYPE_INT32, TYPE_INT64, TYPE_BOOL, TYPE_DOUBLE } from '../constants/ocr-model-reader.constants';

class ProtoReader {
  private position = 0;
  private readonly view: DataView;

  constructor(private readonly bytes: Uint8Array) {
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  }

  get done(): boolean {
    return this.position >= this.bytes.length;
  }

  varint(): number {
    let low = 0;
    let high = 0;
    for (let shift = 0; shift < 70; shift += 7) {
      const byte = this.bytes[this.position++];
      const bits = byte & 0x7f;
      if (shift < 28) {
        low += bits * 2 ** shift;
      } else if (shift === 28) {
        low += (bits & 0x0f) * 2 ** 28;
        high += bits >> 4;
      } else {
        high += bits * 2 ** (shift - 32);
      }
      if ((byte & 0x80) === 0) {
        break;
      }
    }
    // Negative int64 values arrive as two's complement, so the high word is read signed.
    return (high | 0) * 2 ** 32 + low;
  }

  next(): ProtoField {
    const tag = this.varint();
    const field = Math.floor(tag / 8);
    const wire = tag & 7;
    if (wire === WIRE_VARINT) {
      return { field, wire, value: this.varint(), bytes: null };
    }
    if (wire === WIRE_BYTES) {
      const length = this.varint();
      const bytes = this.bytes.subarray(this.position, this.position + length);
      this.position += length;
      return { field, wire, value: 0, bytes };
    }
    if (wire === WIRE_FIXED32) {
      const value = this.view.getFloat32(this.position, true);
      this.position += 4;
      return { field, wire, value, bytes: null };
    }
    if (wire === WIRE_FIXED64) {
      const value = this.view.getFloat64(this.position, true);
      this.position += 8;
      return { field, wire, value, bytes: null };
    }
    throw new Error(ocrError(`weight blob: unsupported wire type ${wire}`));
  }
}

const textDecoder = new TextDecoder();

function readPackedVarints(bytes: Uint8Array, target: number[]): void {
  const reader = new ProtoReader(bytes);
  while (!reader.done) {
    target.push(reader.varint());
  }
}

function readRawData(bytes: Uint8Array, dataType: number, size: number): Float32Array | Float64Array {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (dataType === TYPE_FLOAT) {
    const out = new Float32Array(size);
    for (let i = 0; i < size; i++) {
      out[i] = view.getFloat32(i * 4, true);
    }
    return out;
  }
  const out = new Float64Array(size);
  for (let i = 0; i < size; i++) {
    if (dataType === TYPE_INT64) {
      out[i] = Number(view.getBigInt64(i * 8, true));
    } else if (dataType === TYPE_INT32) {
      out[i] = view.getInt32(i * 4, true);
    } else if (dataType === TYPE_BOOL) {
      out[i] = view.getUint8(i);
    } else if (dataType === TYPE_DOUBLE) {
      out[i] = view.getFloat64(i * 8, true);
    } else {
      throw new Error(ocrError(`weight blob: unsupported tensor type ${dataType}`));
    }
  }
  return out;
}

function readTensor(bytes: Uint8Array): { name: string; tensor: OcrTensor } {
  const reader = new ProtoReader(bytes);
  const dims: number[] = [];
  const floats: number[] = [];
  const ints: number[] = [];
  let dataType = TYPE_FLOAT;
  let name = '';
  let raw: Uint8Array | null = null;
  while (!reader.done) {
    const item = reader.next();
    if (item.field === 1) {
      item.bytes ? readPackedVarints(item.bytes, dims) : dims.push(item.value);
    } else if (item.field === 2) {
      dataType = item.value;
    } else if (item.field === 4) {
      if (item.bytes) {
        const view = new DataView(item.bytes.buffer, item.bytes.byteOffset, item.bytes.byteLength);
        for (let i = 0; i < item.bytes.length; i += 4) {
          floats.push(view.getFloat32(i, true));
        }
      } else {
        floats.push(item.value);
      }
    } else if (item.field === 5 || item.field === 7) {
      item.bytes ? readPackedVarints(item.bytes, ints) : ints.push(item.value);
    } else if (item.field === 8 && item.bytes) {
      name = textDecoder.decode(item.bytes);
    } else if (item.field === 9 && item.bytes) {
      raw = item.bytes;
    }
  }
  const size = tensorSize(dims);
  const isInt = dataType !== TYPE_FLOAT;
  let data: Float32Array | Float64Array;
  if (raw) {
    data = readRawData(raw, dataType, size);
  } else if (isInt) {
    data = Float64Array.from(ints);
  } else {
    data = Float32Array.from(floats);
  }
  return { name, tensor: { dims, data, isInt } };
}

function readAttribute(bytes: Uint8Array): { name: string; value: OcrAttribute } {
  const reader = new ProtoReader(bytes);
  let name = '';
  let value: OcrAttribute = 0;
  const ints: number[] = [];
  const floats: number[] = [];
  while (!reader.done) {
    const item = reader.next();
    if (item.field === 1 && item.bytes) {
      name = textDecoder.decode(item.bytes);
    } else if (item.field === 2 || item.field === 3) {
      value = item.value;
    } else if (item.field === 4 && item.bytes) {
      value = textDecoder.decode(item.bytes);
    } else if (item.field === 5 && item.bytes) {
      value = readTensor(item.bytes).tensor;
    } else if (item.field === 7) {
      if (item.bytes) {
        const view = new DataView(item.bytes.buffer, item.bytes.byteOffset, item.bytes.byteLength);
        for (let i = 0; i < item.bytes.length; i += 4) {
          floats.push(view.getFloat32(i, true));
        }
      } else {
        floats.push(item.value);
      }
      value = floats;
    } else if (item.field === 8) {
      item.bytes ? readPackedVarints(item.bytes, ints) : ints.push(item.value);
      value = ints;
    }
  }
  return { name, value };
}

function readNode(bytes: Uint8Array): OcrGraphNode {
  const reader = new ProtoReader(bytes);
  const inputs: string[] = [];
  const outputs: string[] = [];
  const attributes: Record<string, OcrAttribute> = {};
  let op = '';
  while (!reader.done) {
    const item = reader.next();
    if (!item.bytes) {
      continue;
    }
    if (item.field === 1) {
      inputs.push(textDecoder.decode(item.bytes));
    } else if (item.field === 2) {
      outputs.push(textDecoder.decode(item.bytes));
    } else if (item.field === 4) {
      op = textDecoder.decode(item.bytes);
    } else if (item.field === 5) {
      const attribute = readAttribute(item.bytes);
      attributes[attribute.name] = attribute.value;
    }
  }
  return { op, inputs, outputs, attributes };
}

function readValueName(bytes: Uint8Array): string {
  const reader = new ProtoReader(bytes);
  while (!reader.done) {
    const item = reader.next();
    if (item.field === 1 && item.bytes) {
      return textDecoder.decode(item.bytes);
    }
  }
  return '';
}

function readGraph(bytes: Uint8Array): OcrGraph {
  const reader = new ProtoReader(bytes);
  const nodes: OcrGraphNode[] = [];
  const initializers = new Map<string, OcrTensor>();
  const declaredInputs: string[] = [];
  const outputs: string[] = [];
  while (!reader.done) {
    const item = reader.next();
    if (!item.bytes) {
      continue;
    }
    if (item.field === 1) {
      nodes.push(readNode(item.bytes));
    } else if (item.field === 5) {
      const entry = readTensor(item.bytes);
      initializers.set(entry.name, entry.tensor);
    } else if (item.field === 11) {
      declaredInputs.push(readValueName(item.bytes));
    } else if (item.field === 12) {
      outputs.push(readValueName(item.bytes));
    }
  }
  const inputs = declaredInputs.filter((name) => !initializers.has(name));
  return { nodes, initializers, inputs, outputs };
}

/** Reads the open ONNX container format (a protobuf file) into a plain graph the runtime can execute. */
export function readOcrModel(bytes: Uint8Array): OcrGraph {
  const reader = new ProtoReader(bytes);
  while (!reader.done) {
    const item = reader.next();
    if (item.field === 7 && item.bytes) {
      return readGraph(item.bytes);
    }
  }
  throw new Error(ocrError('weight blob has no executable graph'));
}
