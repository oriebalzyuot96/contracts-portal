/**
 * Synchronous DEFLATE decoder (RFC 1950/1951) for the reads that cannot wait on the browser's
 * asynchronous DecompressionStream: content streams read while editing text, and damaged streams
 * the native decoder rejects. It is tolerant the way readers must be: a missing zlib header, a
 * missing checksum or a truncated stream yields what was decoded so far.
 */
import { PdfLimitError } from '../errors';
import type { Huffman } from '../models/filters-huffman.model';

const LENGTH_BASE = [
  3, 4, 5, 6, 7, 8, 9, 10, 11, 13, 15, 17, 19, 23, 27, 31, 35, 43, 51, 59, 67, 83, 99, 115, 131,
  163, 195, 227, 258,
];
const LENGTH_EXTRA = [
  0, 0, 0, 0, 0, 0, 0, 0, 1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 0,
];
const DIST_BASE = [
  1, 2, 3, 4, 5, 7, 9, 13, 17, 25, 33, 49, 65, 97, 129, 193, 257, 385, 513, 769, 1025, 1537, 2049,
  3073, 4097, 6145, 8193, 12289, 16385, 24577,
];
const DIST_EXTRA = [
  0, 0, 0, 0, 1, 1, 2, 2, 3, 3, 4, 4, 5, 5, 6, 6, 7, 7, 8, 8, 9, 9, 10, 10, 11, 11, 12, 12, 13, 13,
];
const CODE_LENGTH_ORDER = [16, 17, 18, 0, 8, 7, 9, 6, 10, 5, 11, 4, 12, 3, 13, 2, 14, 1, 15];
function buildHuffman(lengths: ArrayLike<number>, count: number): Huffman {
  let maxBits = 0;
  for (let i = 0; i < count; i++) if (lengths[i] > maxBits) maxBits = lengths[i];
  const table = new Int32Array(1 << Math.max(maxBits, 1)).fill(-1);
  let code = 0;
  for (let len = 1; len <= maxBits; len++) {
    for (let symbol = 0; symbol < count; symbol++) {
      if (lengths[symbol] !== len) continue;
      let reversed = 0;
      for (let i = 0; i < len; i++) reversed |= ((code >> i) & 1) << (len - 1 - i);
      for (let fill = reversed; fill < table.length; fill += 1 << len)
        table[fill] = (symbol << 4) | len;
      code++;
    }
    code <<= 1;
  }
  return { table, bits: maxBits };
}

let fixedLiteral: Huffman | null = null;
let fixedDistance: Huffman | null = null;

function fixedTables(): [Huffman, Huffman] {
  if (!fixedLiteral || !fixedDistance) {
    const lengths = new Uint8Array(288);
    lengths.fill(8, 0, 144);
    lengths.fill(9, 144, 256);
    lengths.fill(7, 256, 280);
    lengths.fill(8, 280, 288);
    fixedLiteral = buildHuffman(lengths, 288);
    fixedDistance = buildHuffman(new Uint8Array(30).fill(5), 30);
  }
  return [fixedLiteral, fixedDistance];
}

class Truncated extends Error {}

class Output {
  buffer: Uint8Array;
  length = 0;

  constructor(
    hint: number,
    private readonly cap: number
  ) {
    this.buffer = new Uint8Array(Math.min(Math.max(hint, 1024), cap + 1));
  }

  ensure(extra: number): void {
    const needed = this.length + extra;
    if (needed > this.cap) throw new PdfLimitError(`Decompressed stream exceeds ${this.cap} bytes`);
    if (needed <= this.buffer.length) return;
    const grown = new Uint8Array(Math.min(this.cap, Math.max(needed, this.buffer.length * 2)));
    grown.set(this.buffer.subarray(0, this.length));
    this.buffer = grown;
  }
}

class BitReader {
  pos: number;
  bitBuffer = 0;
  bitCount = 0;

  constructor(
    readonly data: Uint8Array,
    start: number
  ) {
    this.pos = start;
  }

  need(count: number): void {
    while (this.bitCount < count) {
      if (this.pos >= this.data.length) throw new Truncated();
      this.bitBuffer |= this.data[this.pos++] << this.bitCount;
      this.bitCount += 8;
    }
  }

  bits(count: number): number {
    if (count === 0) return 0;
    this.need(count);
    const value = this.bitBuffer & ((1 << count) - 1);
    this.bitBuffer >>>= count;
    this.bitCount -= count;
    return value;
  }

  symbol(huffman: Huffman): number {
    while (this.bitCount < huffman.bits && this.pos < this.data.length) {
      this.bitBuffer |= this.data[this.pos++] << this.bitCount;
      this.bitCount += 8;
    }
    const entry = huffman.table[this.bitBuffer & ((1 << huffman.bits) - 1)];
    const length = entry & 15;
    if (entry < 0 || length > this.bitCount) throw new Truncated();
    this.bitBuffer >>>= length;
    this.bitCount -= length;
    return entry >> 4;
  }

  alignToByte(): void {
    this.bitBuffer = 0;
    this.bitCount = 0;
  }
}

function readDynamicTables(reader: BitReader): [Huffman, Huffman] {
  const literals = reader.bits(5) + 257;
  const distances = reader.bits(5) + 1;
  const codeLengthCount = reader.bits(4) + 4;
  const codeLengths = new Uint8Array(19);
  for (let i = 0; i < codeLengthCount; i++) codeLengths[CODE_LENGTH_ORDER[i]] = reader.bits(3);
  const codeLengthTable = buildHuffman(codeLengths, 19);
  const lengths = new Uint8Array(literals + distances);
  for (let i = 0; i < lengths.length; ) {
    const symbol = reader.symbol(codeLengthTable);
    if (symbol < 16) {
      lengths[i++] = symbol;
      continue;
    }
    let repeat: number;
    let value = 0;
    if (symbol === 16) {
      if (i === 0) throw new Error('Invalid repeat in deflate code lengths');
      value = lengths[i - 1];
      repeat = 3 + reader.bits(2);
    } else if (symbol === 17) {
      repeat = 3 + reader.bits(3);
    } else {
      repeat = 11 + reader.bits(7);
    }
    if (i + repeat > lengths.length) throw new Error('Deflate code lengths overflow');
    lengths.fill(value, i, i + repeat);
    i += repeat;
  }
  return [
    buildHuffman(lengths.subarray(0, literals), literals),
    buildHuffman(lengths.subarray(literals), distances),
  ];
}

/** Whether the bytes start with a zlib header (CMF/FLG with deflate method and a valid check). */
export function hasZlibHeader(data: Uint8Array): boolean {
  return (
    data.length >= 2 &&
    (data[0] & 0x0f) === 8 &&
    data[0] >> 4 <= 7 &&
    ((data[0] << 8) | data[1]) % 31 === 0
  );
}

/**
 * Inflates zlib (or raw deflate) data. Throws {@link PdfLimitError} past `cap` output bytes; any
 * other damage ends decoding with the bytes recovered so far.
 */
export function inflateSync(data: Uint8Array, cap: number): Uint8Array {
  const zlib = hasZlibHeader(data);
  const reader = new BitReader(data, zlib ? 2 : 0);
  const out = new Output(data.length * 4, cap);
  try {
    let last = false;
    while (!last) {
      last = reader.bits(1) === 1;
      const type = reader.bits(2);
      if (type === 0) {
        reader.alignToByte();
        if (reader.pos + 4 > data.length) throw new Truncated();
        const len = data[reader.pos] | (data[reader.pos + 1] << 8);
        reader.pos += 4;
        const available = Math.min(len, data.length - reader.pos);
        out.ensure(available);
        out.buffer.set(data.subarray(reader.pos, reader.pos + available), out.length);
        out.length += available;
        reader.pos += available;
        if (available < len) throw new Truncated();
        continue;
      }
      if (type === 3) throw new Error('Invalid deflate block type');
      const [literal, distance] = type === 1 ? fixedTables() : readDynamicTables(reader);
      for (;;) {
        const symbol = reader.symbol(literal);
        if (symbol < 256) {
          out.ensure(1);
          out.buffer[out.length++] = symbol;
          continue;
        }
        if (symbol === 256) break;
        const lengthIndex = symbol - 257;
        if (lengthIndex >= 29) throw new Error('Invalid deflate length code');
        const length = LENGTH_BASE[lengthIndex] + reader.bits(LENGTH_EXTRA[lengthIndex]);
        const distanceSymbol = reader.symbol(distance);
        if (distanceSymbol >= 30) throw new Error('Invalid deflate distance code');
        const back = DIST_BASE[distanceSymbol] + reader.bits(DIST_EXTRA[distanceSymbol]);
        if (back > out.length) throw new Error('Deflate distance too far back');
        out.ensure(length);
        const buffer = out.buffer;
        let at = out.length;
        for (let i = 0; i < length; i++, at++) buffer[at] = buffer[at - back];
        out.length = at;
      }
    }
  } catch (error) {
    if (error instanceof PdfLimitError) throw error;
  }
  return out.buffer.subarray(0, out.length);
}
