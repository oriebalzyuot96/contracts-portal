/** Big-endian reads over a byte range, each checked against the range's end. */
import { FontParseError } from './font-errors';

export class BinaryReader {
  readonly length: number;

  /** `base` is the absolute offset of `bytes[0]` in the font file, for error messages. */
  constructor(
    readonly bytes: Uint8Array,
    readonly base = 0
  ) {
    this.length = bytes.length;
  }

  #check(offset: number, size: number): void {
    if (!Number.isInteger(offset) || offset < 0 || offset + size > this.length) {
      throw new FontParseError(
        `read of ${size} bytes outside the table (length ${this.length})`,
        this.base + (Number.isFinite(offset) ? offset : 0)
      );
    }
  }

  /** Whether `size` bytes at `offset` lie inside the range. */
  has(offset: number, size: number): boolean {
    return Number.isInteger(offset) && offset >= 0 && offset + size <= this.length;
  }

  u8(offset: number): number {
    this.#check(offset, 1);
    return this.bytes[offset];
  }

  i8(offset: number): number {
    const v = this.u8(offset);
    return v > 127 ? v - 256 : v;
  }

  u16(offset: number): number {
    this.#check(offset, 2);
    return (this.bytes[offset] << 8) | this.bytes[offset + 1];
  }

  i16(offset: number): number {
    const v = this.u16(offset);
    return v > 32767 ? v - 65536 : v;
  }

  u24(offset: number): number {
    this.#check(offset, 3);
    return (this.bytes[offset] << 16) | (this.bytes[offset + 1] << 8) | this.bytes[offset + 2];
  }

  u32(offset: number): number {
    this.#check(offset, 4);
    return (
      ((this.bytes[offset] << 24) |
        (this.bytes[offset + 1] << 16) |
        (this.bytes[offset + 2] << 8) |
        this.bytes[offset + 3]) >>>
      0
    );
  }

  i32(offset: number): number {
    return this.u32(offset) | 0;
  }

  /** 16.16 fixed-point number. */
  fixed(offset: number): number {
    return this.i32(offset) / 65536;
  }

  tag(offset: number): string {
    this.#check(offset, 4);
    return String.fromCharCode(
      this.bytes[offset],
      this.bytes[offset + 1],
      this.bytes[offset + 2],
      this.bytes[offset + 3]
    );
  }

  /** A sub-range; the copy-free view keeps the bounds of the new range. */
  slice(offset: number, size: number): Uint8Array {
    this.#check(offset, size);
    return this.bytes.subarray(offset, offset + size);
  }

  /** A reader over a sub-range starting at `offset` (to the end, or `size` bytes). */
  sub(offset: number, size?: number): BinaryReader {
    const length = size ?? this.length - offset;
    this.#check(offset, length);
    return new BinaryReader(this.bytes.subarray(offset, offset + length), this.base + offset);
  }
}

/** Growable big-endian writer for building font tables. */
export class BinaryWriter {
  #buffer = new Uint8Array(1024);
  #length = 0;

  get length(): number {
    return this.#length;
  }

  #ensure(extra: number): void {
    if (this.#length + extra <= this.#buffer.length) return;
    let size = this.#buffer.length * 2;
    while (size < this.#length + extra) size *= 2;
    const next = new Uint8Array(size);
    next.set(this.#buffer.subarray(0, this.#length));
    this.#buffer = next;
  }

  u8(v: number): this {
    this.#ensure(1);
    this.#buffer[this.#length++] = v & 0xff;
    return this;
  }

  u16(v: number): this {
    this.#ensure(2);
    this.#buffer[this.#length++] = (v >> 8) & 0xff;
    this.#buffer[this.#length++] = v & 0xff;
    return this;
  }

  i16(v: number): this {
    return this.u16(v < 0 ? v + 65536 : v);
  }

  u32(v: number): this {
    this.#ensure(4);
    this.#buffer[this.#length++] = (v >>> 24) & 0xff;
    this.#buffer[this.#length++] = (v >>> 16) & 0xff;
    this.#buffer[this.#length++] = (v >>> 8) & 0xff;
    this.#buffer[this.#length++] = v & 0xff;
    return this;
  }

  tag(t: string): this {
    for (let i = 0; i < 4; i++) this.u8(t.charCodeAt(i) || 0x20);
    return this;
  }

  bytes(data: Uint8Array): this {
    this.#ensure(data.length);
    this.#buffer.set(data, this.#length);
    this.#length += data.length;
    return this;
  }

  /** Zero bytes up to a multiple of `n`. */
  pad(n: number): this {
    while (this.#length % n) this.u8(0);
    return this;
  }

  /** Overwrites a u32 already written. */
  setU32(at: number, v: number): void {
    this.#buffer[at] = (v >>> 24) & 0xff;
    this.#buffer[at + 1] = (v >>> 16) & 0xff;
    this.#buffer[at + 2] = (v >>> 8) & 0xff;
    this.#buffer[at + 3] = v & 0xff;
  }

  toBytes(): Uint8Array {
    return this.#buffer.slice(0, this.#length);
  }
}
