/**
 * Incremental SHA-256, SHA-384 and SHA-512. WebCrypto digests one buffer only, so hashing a
 * signature's two byte ranges with it means joining them into a copy of the whole file; these
 * hashers take the ranges as views instead. Round constants are derived (fractional parts of the
 * roots of the first primes) rather than listed.
 */
import { HashName } from '../enums/signatures-hash-name.enum';
import type { IncrementalHash } from '../types/signatures-sha2.types';

const MASK64 = (1n << 64n) - 1n;
const TWO32 = 4294967296;

function integerRoot(n: bigint, k: bigint): bigint {
  let x = 1n << (BigInt(n.toString(2).length) / k + 1n);
  for (;;) {
    const y = ((k - 1n) * x + n / x ** (k - 1n)) / k;
    if (y >= x) return x;
    x = y;
  }
}

function firstPrimes(count: number): number[] {
  const primes: number[] = [];
  for (let n = 2; primes.length < count; n++) if (primes.every(p => n % p !== 0)) primes.push(n);
  return primes;
}

/** The first 64 bits of the fractional part of each prime's k-th root, as [high, low] words. */
function rootFractions(primes: readonly number[], k: bigint): Uint32Array {
  const out = new Uint32Array(primes.length * 2);
  primes.forEach((p, i) => {
    const value = integerRoot(BigInt(p) << (64n * k), k) & MASK64;
    out[i * 2] = Number(value >> 32n);
    out[i * 2 + 1] = Number(value & 0xffffffffn);
  });
  return out;
}

let constants: { k: Uint32Array; h512: Uint32Array; h384: Uint32Array } | null = null;

function tables(): { k: Uint32Array; h512: Uint32Array; h384: Uint32Array } {
  if (!constants) {
    const primes = firstPrimes(80);
    constants = {
      k: rootFractions(primes, 3n),
      h512: rootFractions(primes.slice(0, 8), 2n),
      h384: rootFractions(primes.slice(8, 16), 2n),
    };
  }
  return constants;
}

/** Block buffering and padding shared by both word sizes. */
abstract class Sha2Base implements IncrementalHash {
  readonly #block: Uint8Array;
  #filled = 0;
  #length = 0;
  #done = false;

  protected constructor(
    private readonly blockSize: number,
    private readonly lengthBytes: number
  ) {
    this.#block = new Uint8Array(blockSize);
  }

  protected abstract compress(data: Uint8Array, offset: number): void;
  protected abstract output(): Uint8Array;

  update(data: Uint8Array): this {
    if (this.#done) throw new Error('The hash was already finished');
    this.#length += data.length;
    let at = 0;
    if (this.#filled) {
      const take = Math.min(this.blockSize - this.#filled, data.length);
      this.#block.set(data.subarray(0, take), this.#filled);
      this.#filled += take;
      at = take;
      if (this.#filled < this.blockSize) return this;
      this.compress(this.#block, 0);
      this.#filled = 0;
    }
    for (; at + this.blockSize <= data.length; at += this.blockSize) this.compress(data, at);
    if (at < data.length) {
      this.#block.set(data.subarray(at));
      this.#filled = data.length - at;
    }
    return this;
  }

  digest(): Uint8Array {
    if (!this.#done) {
      this.#done = true;
      const bits = this.#length * 8;
      const padded = new Uint8Array(
        this.#filled + 1 + this.lengthBytes <= this.blockSize ? this.blockSize : this.blockSize * 2
      );
      padded.set(this.#block.subarray(0, this.#filled));
      padded[this.#filled] = 0x80;
      const view = new DataView(padded.buffer);
      view.setUint32(padded.length - 8, Math.floor(bits / TWO32));
      view.setUint32(padded.length - 4, bits >>> 0);
      for (let at = 0; at < padded.length; at += this.blockSize) this.compress(padded, at);
    }
    return this.output();
  }
}

export class Sha256 extends Sha2Base {
  readonly #h = new Int32Array(8);
  readonly #w = new Int32Array(64);
  readonly #k: Uint32Array;

  constructor() {
    super(64, 8);
    const t = tables();
    this.#k = t.k;
    for (let i = 0; i < 8; i++) this.#h[i] = t.h512[i * 2];
  }

  protected compress(data: Uint8Array, offset: number): void {
    const w = this.#w;
    const k = this.#k;
    const h = this.#h;
    for (let i = 0; i < 16; i++) {
      const p = offset + i * 4;
      w[i] = (data[p] << 24) | (data[p + 1] << 16) | (data[p + 2] << 8) | data[p + 3];
    }
    for (let i = 16; i < 64; i++) {
      const x = w[i - 15];
      const y = w[i - 2];
      const s0 = ((x >>> 7) | (x << 25)) ^ ((x >>> 18) | (x << 14)) ^ (x >>> 3);
      const s1 = ((y >>> 17) | (y << 15)) ^ ((y >>> 19) | (y << 13)) ^ (y >>> 10);
      w[i] = (w[i - 16] + s0 + w[i - 7] + s1) | 0;
    }
    let [a, b, c, d, e, f, g, hh] = h;
    for (let i = 0; i < 64; i++) {
      const s1 = ((e >>> 6) | (e << 26)) ^ ((e >>> 11) | (e << 21)) ^ ((e >>> 25) | (e << 7));
      const t1 = (hh + s1 + ((e & f) ^ (~e & g)) + k[i * 2] + w[i]) | 0;
      const s0 = ((a >>> 2) | (a << 30)) ^ ((a >>> 13) | (a << 19)) ^ ((a >>> 22) | (a << 10));
      const t2 = (s0 + ((a & b) ^ (a & c) ^ (b & c))) | 0;
      hh = g;
      g = f;
      f = e;
      e = (d + t1) | 0;
      d = c;
      c = b;
      b = a;
      a = (t1 + t2) | 0;
    }
    h[0] += a;
    h[1] += b;
    h[2] += c;
    h[3] += d;
    h[4] += e;
    h[5] += f;
    h[6] += g;
    h[7] += hh;
  }

  protected output(): Uint8Array {
    const out = new Uint8Array(32);
    const view = new DataView(out.buffer);
    for (let i = 0; i < 8; i++) view.setInt32(i * 4, this.#h[i]);
    return out;
  }
}

/** SHA-512, and SHA-384 as its truncation with other initial values. 64-bit words as two halves. */
export class Sha512 extends Sha2Base {
  readonly #h = new Int32Array(16);
  readonly #w = new Int32Array(160);
  readonly #k: Uint32Array;
  readonly #outputBytes: number;

  constructor(variant: HashName.Sha384 | HashName.Sha512 = HashName.Sha512) {
    super(128, 16);
    const t = tables();
    this.#k = t.k;
    this.#h.set(variant === HashName.Sha384 ? t.h384 : t.h512);
    this.#outputBytes = variant === HashName.Sha384 ? 48 : 64;
  }

  protected compress(data: Uint8Array, offset: number): void {
    const w = this.#w;
    const k = this.#k;
    const h = this.#h;
    for (let i = 0; i < 32; i++) {
      const p = offset + i * 4;
      w[i] = (data[p] << 24) | (data[p + 1] << 16) | (data[p + 2] << 8) | data[p + 3];
    }
    for (let i = 16; i < 80; i++) {
      const xh = w[(i - 15) * 2];
      const xl = w[(i - 15) * 2 + 1];
      const yh = w[(i - 2) * 2];
      const yl = w[(i - 2) * 2 + 1];
      const s0h = ((xh >>> 1) | (xl << 31)) ^ ((xh >>> 8) | (xl << 24)) ^ (xh >>> 7);
      const s0l = ((xl >>> 1) | (xh << 31)) ^ ((xl >>> 8) | (xh << 24)) ^ ((xl >>> 7) | (xh << 25));
      const s1h = ((yh >>> 19) | (yl << 13)) ^ ((yl >>> 29) | (yh << 3)) ^ (yh >>> 6);
      const s1l =
        ((yl >>> 19) | (yh << 13)) ^ ((yh >>> 29) | (yl << 3)) ^ ((yl >>> 6) | (yh << 26));
      const low =
        (w[(i - 16) * 2 + 1] >>> 0) + (s0l >>> 0) + (w[(i - 7) * 2 + 1] >>> 0) + (s1l >>> 0);
      w[i * 2 + 1] = low | 0;
      w[i * 2] = (w[(i - 16) * 2] + s0h + w[(i - 7) * 2] + s1h + Math.floor(low / TWO32)) | 0;
    }
    let ah = h[0];
    let al = h[1];
    let bh = h[2];
    let bl = h[3];
    let ch = h[4];
    let cl = h[5];
    let dh = h[6];
    let dl = h[7];
    let eh = h[8];
    let el = h[9];
    let fh = h[10];
    let fl = h[11];
    let gh = h[12];
    let gl = h[13];
    let hh = h[14];
    let hl = h[15];
    for (let i = 0; i < 80; i++) {
      const s1h =
        ((eh >>> 14) | (el << 18)) ^ ((eh >>> 18) | (el << 14)) ^ ((el >>> 9) | (eh << 23));
      const s1l =
        ((el >>> 14) | (eh << 18)) ^ ((el >>> 18) | (eh << 14)) ^ ((eh >>> 9) | (el << 23));
      const chh = (eh & fh) ^ (~eh & gh);
      const chl = (el & fl) ^ (~el & gl);
      const t1low = (hl >>> 0) + (s1l >>> 0) + (chl >>> 0) + k[i * 2 + 1] + (w[i * 2 + 1] >>> 0);
      const t1l = t1low | 0;
      const t1h = (hh + s1h + chh + k[i * 2] + w[i * 2] + Math.floor(t1low / TWO32)) | 0;
      const s0h = ((ah >>> 28) | (al << 4)) ^ ((al >>> 2) | (ah << 30)) ^ ((al >>> 7) | (ah << 25));
      const s0l = ((al >>> 28) | (ah << 4)) ^ ((ah >>> 2) | (al << 30)) ^ ((ah >>> 7) | (al << 25));
      const majh = (ah & bh) ^ (ah & ch) ^ (bh & ch);
      const majl = (al & bl) ^ (al & cl) ^ (bl & cl);
      const t2low = (s0l >>> 0) + (majl >>> 0);
      const t2l = t2low | 0;
      const t2h = (s0h + majh + Math.floor(t2low / TWO32)) | 0;
      hh = gh;
      hl = gl;
      gh = fh;
      gl = fl;
      fh = eh;
      fl = el;
      const elow = (dl >>> 0) + (t1l >>> 0);
      el = elow | 0;
      eh = (dh + t1h + Math.floor(elow / TWO32)) | 0;
      dh = ch;
      dl = cl;
      ch = bh;
      cl = bl;
      bh = ah;
      bl = al;
      const alow = (t1l >>> 0) + (t2l >>> 0);
      al = alow | 0;
      ah = (t1h + t2h + Math.floor(alow / TWO32)) | 0;
    }
    const add = (i: number, high: number, low: number) => {
      const sum = (h[i + 1] >>> 0) + (low >>> 0);
      h[i + 1] = sum | 0;
      h[i] = (h[i] + high + Math.floor(sum / TWO32)) | 0;
    };
    add(0, ah, al);
    add(2, bh, bl);
    add(4, ch, cl);
    add(6, dh, dl);
    add(8, eh, el);
    add(10, fh, fl);
    add(12, gh, gl);
    add(14, hh, hl);
  }

  protected output(): Uint8Array {
    const out = new Uint8Array(64);
    const view = new DataView(out.buffer);
    for (let i = 0; i < 16; i++) view.setInt32(i * 4, this.#h[i]);
    return out.subarray(0, this.#outputBytes);
  }
}

/** An incremental hasher for the algorithm, or null for one only WebCrypto provides (SHA-1). */
export function createIncrementalHash(hash: HashName): IncrementalHash | null {
  if (hash === HashName.Sha256) return new Sha256();
  if (hash === HashName.Sha384 || hash === HashName.Sha512) return new Sha512(hash);
  return null;
}
