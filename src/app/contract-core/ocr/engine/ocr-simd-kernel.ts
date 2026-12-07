import { I32, V128, PAGE_BYTES, ADD, SHL, LOOP, END, BR_IF_LOOP, LT_U, F32_ADD } from '../constants/ocr-simd-kernel.constants';
import { constant, f32Load, f32Store, get, lane, leb, name, section, set, simd, V_ADD, V_LOAD, V_MUL, V_ZERO } from '../utils/ocr-wasm-ops.util';
import type { OcrPackedRows } from '../models/ocr-packed-rows.model';
import type { DotRows } from '../types/dot-rows.types';
import type { Axpy } from '../types/axpy.types';
import type { Axpy4 } from '../types/axpy4.types';

/**
 * Body of dotRows(a, b, c, m, n, k): c[i][j] += dot(a[i], b[j]) for m rows of a and n rows of b,
 * each k floats long. n and k must be multiples of 4; four rows of b are reduced per pass so
 * every load of a feeds four multiply-adds.
 */
function dotRowsBody(): number[] {
  const [A, B, C, M, N, K] = [0, 1, 2, 3, 4, 5];
  const [I, J, AP, BP, KB, AEND] = [6, 7, 8, 9, 10, 11];
  const [ACC0, VA] = [12, 16];
  const accumulate = (index: number, rowOffsetLocals: number[]) => [
    ...get(ACC0 + index),
    ...get(VA),
    ...get(BP),
    ...rowOffsetLocals,
    ...V_LOAD,
    ...V_MUL,
    ...V_ADD,
    ...set(ACC0 + index),
  ];
  const twoKb = [...get(KB), ...constant(1), ...SHL];
  const storeSum = (index: number) => [
    ...get(C),
    ...get(C),
    ...f32Load(index * 4),
    ...get(ACC0 + index),
    ...lane(0),
    ...get(ACC0 + index),
    ...lane(1),
    ...F32_ADD,
    ...get(ACC0 + index),
    ...lane(2),
    ...get(ACC0 + index),
    ...lane(3),
    ...F32_ADD,
    ...F32_ADD,
    ...F32_ADD,
    ...f32Store(index * 4),
  ];
  const code = [
    ...get(K),
    ...constant(2),
    ...SHL,
    ...set(KB),
    ...LOOP,
    ...get(B),
    ...set(BP),
    ...constant(0),
    ...set(J),
    ...LOOP,
    ...[0, 1, 2, 3].flatMap((index) => [...V_ZERO, ...set(ACC0 + index)]),
    ...get(A),
    ...set(AP),
    ...get(A),
    ...get(KB),
    ...ADD,
    ...set(AEND),
    ...LOOP,
    ...get(AP),
    ...V_LOAD,
    ...set(VA),
    ...accumulate(0, []),
    ...accumulate(1, [...get(KB), ...ADD]),
    ...accumulate(2, [...twoKb, ...ADD]),
    ...accumulate(3, [...twoKb, ...ADD, ...get(KB), ...ADD]),
    ...get(BP),
    ...constant(16),
    ...ADD,
    ...set(BP),
    ...get(AP),
    ...constant(16),
    ...ADD,
    ...[0x22, AP],
    ...get(AEND),
    ...LT_U,
    ...BR_IF_LOOP,
    ...END,
    ...[0, 1, 2, 3].flatMap(storeSum),
    ...get(C),
    ...constant(16),
    ...ADD,
    ...set(C),
    ...get(BP),
    ...twoKb,
    ...ADD,
    ...get(KB),
    ...ADD,
    ...set(BP),
    ...get(J),
    ...constant(4),
    ...ADD,
    ...[0x22, J],
    ...get(N),
    ...LT_U,
    ...BR_IF_LOOP,
    ...END,
    ...get(A),
    ...get(KB),
    ...ADD,
    ...set(A),
    ...get(I),
    ...constant(1),
    ...ADD,
    ...[0x22, I],
    ...get(M),
    ...LT_U,
    ...BR_IF_LOOP,
    ...END,
    ...END,
  ];
  const locals = [2, 6, I32, 5, V128];
  return [...leb(locals.length + code.length), ...locals, ...code];
}

/** Body of axpy(x, out, count, weight): out[i] += weight * x[i], four at a time with a scalar tail. */
function axpyBody(): number[] {
  const [X, OUT, COUNT, W, STOP, VW] = [0, 1, 2, 3, 4, 5];
  const BLOCK = [0x02, 0x40];
  const GE_U = [0x4f];
  const BR_IF_BLOCK = [0x0d, 0x00];
  const advance = (local: number, bytes: number) => [...get(local), ...constant(bytes), ...ADD];
  const guardedLoop = (body: number[], step: number) => [
    ...BLOCK,
    ...get(OUT),
    ...get(STOP),
    ...GE_U,
    ...BR_IF_BLOCK,
    ...LOOP,
    ...body,
    ...advance(X, step),
    ...set(X),
    ...advance(OUT, step),
    ...[0x22, OUT],
    ...get(STOP),
    ...LT_U,
    ...BR_IF_LOOP,
    ...END,
    ...END,
  ];
  const code = [
    ...get(W),
    ...simd(19),
    ...set(VW),
    ...get(OUT),
    ...get(COUNT),
    ...constant(2),
    ...[0x76],
    ...constant(4),
    ...SHL,
    ...ADD,
    ...set(STOP),
    ...guardedLoop(
      [...get(OUT), ...get(OUT), ...V_LOAD, ...get(X), ...V_LOAD, ...get(VW), ...V_MUL, ...V_ADD, ...simd(11, 0x02, 0x00)],
      16
    ),
    ...get(OUT),
    ...get(COUNT),
    ...constant(3),
    ...[0x71],
    ...constant(2),
    ...SHL,
    ...ADD,
    ...set(STOP),
    ...guardedLoop(
      [...get(OUT), ...get(OUT), ...f32Load(0), ...get(X), ...f32Load(0), ...get(W), ...[0x94], ...F32_ADD, ...f32Store(0)],
      4
    ),
    ...END,
  ];
  const locals = [2, 1, I32, 1, V128];
  return [...leb(locals.length + code.length), ...locals, ...code];
}

/**
 * Body of axpy4(x, out, count, stride, w0, w1, w2, w3): out[i] += w0*x[i] + w1*x[i+stride] +
 * w2*x[i+2*stride] + w3*x[i+3*stride] (stride in bytes). One pass over out serves four input
 * planes, which is what a 1x1 convolution needs.
 */
function axpy4Body(): number[] {
  const [X, OUT, COUNT, STRIDE, W0, W1, W2, W3] = [0, 1, 2, 3, 4, 5, 6, 7];
  const [STOP, P1, P2, P3, V0, V1, V2, V3] = [8, 9, 10, 11, 12, 13, 14, 15];
  const BLOCK = [0x02, 0x40];
  const GE_U = [0x4f];
  const BR_IF_BLOCK = [0x0d, 0x00];
  const F32_MUL = [0x94];
  const advance = (local: number) => [...get(local), ...constant(16), ...ADD, ...set(local)];
  const tailAdvance = (local: number) => [...get(local), ...constant(4), ...ADD, ...set(local)];
  const term = (pointer: number, weight: number) => [...get(pointer), ...V_LOAD, ...get(weight), ...V_MUL, ...V_ADD];
  const sterm = (pointer: number, weight: number) => [...get(pointer), ...f32Load(0), ...get(weight), ...F32_MUL, ...F32_ADD];
  const loop = (inner: number[], step: (local: number) => number[]) => [
    ...BLOCK,
    ...get(OUT),
    ...get(STOP),
    ...GE_U,
    ...BR_IF_BLOCK,
    ...LOOP,
    ...inner,
    ...[X, P1, P2, P3, OUT].flatMap(step),
    ...get(OUT),
    ...get(STOP),
    ...LT_U,
    ...BR_IF_LOOP,
    ...END,
    ...END,
  ];
  const splat = (weight: number, vector: number) => [...get(weight), ...simd(19), ...set(vector)];
  const code = [
    ...splat(W0, V0),
    ...splat(W1, V1),
    ...splat(W2, V2),
    ...splat(W3, V3),
    ...get(X),
    ...get(STRIDE),
    ...ADD,
    ...set(P1),
    ...get(P1),
    ...get(STRIDE),
    ...ADD,
    ...set(P2),
    ...get(P2),
    ...get(STRIDE),
    ...ADD,
    ...set(P3),
    ...get(OUT),
    ...get(COUNT),
    ...constant(2),
    ...[0x76],
    ...constant(4),
    ...SHL,
    ...ADD,
    ...set(STOP),
    ...loop(
      [
        ...get(OUT),
        ...get(OUT),
        ...V_LOAD,
        ...get(X),
        ...V_LOAD,
        ...get(V0),
        ...V_MUL,
        ...V_ADD,
        ...term(P1, V1),
        ...term(P2, V2),
        ...term(P3, V3),
        ...simd(11, 0x02, 0x00),
      ],
      advance
    ),
    ...get(OUT),
    ...get(COUNT),
    ...constant(3),
    ...[0x71],
    ...constant(2),
    ...SHL,
    ...ADD,
    ...set(STOP),
    ...loop(
      [
        ...get(OUT),
        ...get(OUT),
        ...f32Load(0),
        ...get(X),
        ...f32Load(0),
        ...get(W0),
        ...F32_MUL,
        ...F32_ADD,
        ...sterm(P1, W1),
        ...sterm(P2, W2),
        ...sterm(P3, W3),
        ...f32Store(0),
      ],
      tailAdvance
    ),
    ...END,
  ];
  const locals = [2, 4, I32, 4, V128];
  return [...leb(locals.length + code.length), ...locals, ...code];
}

function moduleBytes(): Uint8Array<ArrayBuffer> {
  const F32 = 0x7d;
  const bytes = [
    0x00, 0x61, 0x73, 0x6d, 0x01, 0x00, 0x00, 0x00,
    ...section(1, [3, 0x60, 6, I32, I32, I32, I32, I32, I32, 0, 0x60, 4, I32, I32, I32, F32, 0, 0x60, 8, I32, I32, I32, I32, F32, F32, F32, F32, 0]),
    ...section(3, [3, 0, 1, 2]),
    ...section(5, [1, 0x00, 1]),
    ...section(7, [4, ...name('memory'), 0x02, 0, ...name('dotRows'), 0x00, 0, ...name('axpy'), 0x00, 1, ...name('axpy4'), 0x00, 2]),
    ...section(10, [3, ...dotRowsBody(), ...axpyBody(), ...axpy4Body()]),
  ];
  return new Uint8Array(bytes);
}

const pad4 =(value: number) => (value + 3) & ~3;

/**
 * A small WebAssembly SIMD routine assembled at run time, used for the dense multiply-add work of
 * the networks. Operands live in the module's own memory: weights are packed once and kept, and
 * `scratch` hands out a region above them that is only valid until the next call.
 */
export class OcrSimdKernel {
  private persistentEnd = 64;
  private view: Float32Array;
  private readonly packed = new WeakMap<object, OcrPackedRows>();

  private constructor(
    private readonly memory: WebAssembly.Memory,
    readonly dotRows: DotRows,
    readonly axpy: Axpy,
    readonly axpy4: Axpy4
  ) {
    this.view = new Float32Array(memory.buffer);
  }

  static create(): OcrSimdKernel | null {
    try {
      const bytes = moduleBytes();
      if (typeof WebAssembly === 'undefined' || !WebAssembly.validate(bytes)) {
        return null;
      }
      const instance = new WebAssembly.Instance(new WebAssembly.Module(bytes));
      const exports = instance.exports;
      return new OcrSimdKernel(exports['memory'] as WebAssembly.Memory, exports['dotRows'] as DotRows, exports['axpy'] as Axpy, exports['axpy4'] as Axpy4);
    } catch {
      return null;
    }
  }

  get floats(): Float32Array {
    if (this.view.buffer !== this.memory.buffer) {
      this.view = new Float32Array(this.memory.buffer);
    }
    return this.view;
  }

  /** Copies `rows` rows of `width` floats into kept memory, zero-padded to multiples of four. */
  packRows(key: object, source: ArrayLike<number>, rows: number, width: number): OcrPackedRows {
    const existing = this.packed.get(key);
    if (existing) {
      return existing;
    }
    const paddedRows = pad4(rows);
    const paddedWidth = pad4(width);
    const pointer = this.persistentEnd;
    this.reserve(pointer + paddedRows * paddedWidth * 4);
    this.persistentEnd = pointer + paddedRows * paddedWidth * 4;
    const floats = this.floats;
    const base = pointer >> 2;
    floats.fill(0, base, base + paddedRows * paddedWidth);
    for (let row = 0; row < rows; row++) {
      for (let column = 0; column < width; column++) {
        floats[base + row * paddedWidth + column] = source[row * width + column];
      }
    }
    const entry = { pointer, rows: paddedRows, width: paddedWidth };
    this.packed.set(key, entry);
    return entry;
  }

  findPacked(key: object): OcrPackedRows | undefined {
    return this.packed.get(key);
  }

  scratch(floatCount: number): number {
    this.reserve(this.persistentEnd + floatCount * 4);
    return this.persistentEnd;
  }

  private reserve(byteEnd: number): void {
    const missing = byteEnd - this.memory.buffer.byteLength;
    if (missing > 0) {
      this.memory.grow(Math.ceil(missing / PAGE_BYTES));
    }
  }
}
