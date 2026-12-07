import { CcittMode } from './ccitt.enum';

export { CcittMode };

/**
 * CCITT bilevel coding for TIFF compressions 2, 3 and 4: Modified Huffman run lengths (ITU-T T.4)
 * and the two-dimensional READ coding of T.4 and T.6. Output is packed 1-bit rows.
 */
const WHITE_TERM =
  '00110101 000111 0111 1000 1011 1100 1110 1111 10011 10100 00111 01000 001000 000011 110100 110101 101010 101011 0100111 0001100 0001000 0010111 0000011 0000100 0101000 0101011 0010011 0100100 0011000 00000010 00000011 00011010 00011011 00010010 00010011 00010100 00010101 00010110 00010111 00101000 00101001 00101010 00101011 00101100 00101101 00000100 00000101 00001010 00001011 01010010 01010011 01010100 01010101 00100100 00100101 01011000 01011001 01011010 01011011 01001010 01001011 00110010 00110011 00110100';
const WHITE_MAKEUP =
  '11011 10010 010111 0110111 00110110 00110111 01100100 01100101 01101000 01100111 011001100 011001101 011010010 011010011 011010100 011010101 011010110 011010111 011011000 011011001 011011010 011011011 010011000 010011001 010011010 011000 010011011';
const BLACK_TERM =
  '0000110111 010 11 10 011 0011 0010 00011 000101 000100 0000100 0000101 0000111 00000100 00000111 000011000 0000010111 0000011000 0000001000 00001100111 00001101000 00001101100 00000110111 00000101000 00000010111 00000011000 000011001010 000011001011 000011001100 000011001101 000001101000 000001101001 000001101010 000001101011 000011010010 000011010011 000011010100 000011010101 000011010110 000011010111 000001101100 000001101101 000011011010 000011011011 000001010100 000001010101 000001010110 000001010111 000001100100 000001100101 000001010010 000001010011 000000100100 000000110111 000000111000 000000100111 000000101000 000001011000 000001011001 000000101011 000000101100 000001011010 000001100110 000001100111';
const BLACK_MAKEUP =
  '0000001111 000011001000 000011001001 000001011011 000000110011 000000110100 000000110101 0000001101100 0000001101101 0000001001010 0000001001011 0000001001100 0000001001101 0000001110010 0000001110011 0000001110100 0000001110101 0000001110110 0000001110111 0000001010010 0000001010011 0000001010100 0000001010101 0000001011010 0000001011011 0000001100100 0000001100101';
const EXT_MAKEUP =
  '00000001000 00000001100 00000001101 000000010010 000000010011 000000010100 000000010101 000000010110 000000010111 000000011100 000000011101 000000011110 000000011111';

/** Mode codes of the two-dimensional coding: vertical offsets -3..3 are stored as 0..6, then the named modes. */
const PASS = 7;
const HORIZONTAL = 8;
const EXTENSION = 9;
const MODES: [string, number][] = [
  ['1', 3],
  ['011', 4],
  ['000011', 5],
  ['0000011', 6],
  ['010', 2],
  ['000010', 1],
  ['0000010', 0],
  ['001', HORIZONTAL],
  ['0001', PASS],
  ['0000001', EXTENSION],
];

/** A binary decoding tree in a flat array: node*2 + bit gives the child; leaves hold -(value + 1), so values must be >= 0. */
class Tree {
  private nodes: number[] = [0, 0];

  constructor(entries: [string, number][]) {
    for (const [code, value] of entries) {
      let n = 0;
      for (let i = 0; i < code.length; i++) {
        const slot = n * 2 + +code[i];
        if (i === code.length - 1) this.nodes[slot] = -(value + 1);
        else {
          if (this.nodes[slot] <= 0) {
            this.nodes[slot] = this.nodes.length / 2;
            this.nodes.push(0, 0);
          }
          n = this.nodes[slot];
        }
      }
    }
  }

  read(r: Reader): number | null {
    let n = 0;
    for (let i = 0; i < 14; i++) {
      const bit = r.bit();
      if (bit < 0) return null;
      const next = this.nodes[n * 2 + bit];
      if (next < 0) return -next - 1;
      if (!next) return null;
      n = next;
    }
    return null;
  }
}

const runs = (term: string, makeup: string): [string, number][] => [
  ...term.split(' ').map((c, i): [string, number] => [c, i]),
  ...makeup.split(' ').map((c, i): [string, number] => [c, (i + 1) * 64]),
  ...EXT_MAKEUP.split(' ').map((c, i): [string, number] => [c, 1792 + i * 64]),
];

let trees: { white: Tree; black: Tree; modes: Tree } | null = null;
const getTrees = () =>
  (trees ??= {
    white: new Tree(runs(WHITE_TERM, WHITE_MAKEUP)),
    black: new Tree(runs(BLACK_TERM, BLACK_MAKEUP)),
    modes: new Tree(MODES),
  });

class Reader {
  pos = 0;
  constructor(private readonly data: Uint8Array) {}

  bit(): number {
    if (this.pos >= this.data.length * 8) return -1;
    const b = (this.data[this.pos >> 3] >> (7 - (this.pos & 7))) & 1;
    this.pos++;
    return b;
  }

  peek(): number {
    return this.pos >= this.data.length * 8
      ? -1
      : (this.data[this.pos >> 3] >> (7 - (this.pos & 7))) & 1;
  }

  align() {
    this.pos = (this.pos + 7) & ~7;
  }

  /** Skips fill bits and an end-of-line code (eleven or more zeros, then a one) when present. */
  skipEol(): boolean {
    const start = this.pos;
    let zeros = 0;
    while (this.peek() === 0) {
      this.pos++;
      zeros++;
    }
    if (zeros >= 11 && this.peek() === 1) {
      this.pos++;
      return true;
    }
    this.pos = start;
    return false;
  }

  get done(): boolean {
    return this.pos >= this.data.length * 8;
  }
}

function readRun(r: Reader, black: boolean): number {
  const t = getTrees();
  let total = 0;
  for (;;) {
    const v = (black ? t.black : t.white).read(r);
    if (v === null) return -1;
    total += v;
    if (v < 64) return total;
  }
}

function line1d(r: Reader, width: number): number[] | null {
  const changes: number[] = [];
  let x = 0;
  let black = false;
  while (x < width) {
    const run = readRun(r, black);
    if (run < 0) return null;
    x += run;
    changes.push(Math.min(x, width));
    black = !black;
  }
  return changes;
}

function line2d(r: Reader, ref: number[], width: number): number[] | null {
  const cur: number[] = [];
  let a0 = -1;
  let colour = 0;
  for (let guard = 0; a0 < width && guard < width * 2 + 8; guard++) {
    const mode = getTrees().modes.read(r);
    if (mode === null || mode === EXTENSION) return null;
    let i = 0;
    while (i < ref.length && (ref[i] <= a0 || (i & 1) !== colour)) i++;
    const b1 = ref[i] ?? width;
    const b2 = ref[i + 1] ?? width;
    if (mode === PASS) a0 = b2;
    else if (mode === HORIZONTAL) {
      const r1 = readRun(r, colour === 1);
      const r2 = readRun(r, colour === 0);
      if (r1 < 0 || r2 < 0) return null;
      const start = Math.max(a0, 0);
      cur.push(Math.min(start + r1, width), Math.min(start + r1 + r2, width));
      a0 = start + r1 + r2;
    } else {
      const a1 = Math.max(b1 + mode - 3, 0);
      cur.push(Math.min(a1, width));
      a0 = a1;
      colour ^= 1;
    }
  }
  return cur;
}

/** Decodes rows of a strip. `blackIsZero` follows the TIFF Photometric tag. */
export function decodeCcitt(
  data: Uint8Array,
  width: number,
  rows: number,
  mode: CcittMode,
  blackIsZero: boolean
): Uint8Array {
  const rowBytes = Math.ceil(width / 8);
  const out = new Uint8Array(rowBytes * rows);
  if (blackIsZero) out.fill(255);
  const r = new Reader(data);
  let ref: number[] = [];
  for (let y = 0; y < rows && !r.done; y++) {
    let changes: number[] | null;
    if (mode === CcittMode.Mh) {
      if (y) r.align();
      changes = line1d(r, width);
    } else if (mode === CcittMode.G4) changes = line2d(r, ref, width);
    else {
      r.skipEol();
      const oneD = mode === CcittMode.G31d || r.bit() === 1;
      changes = oneD ? line1d(r, width) : line2d(r, ref, width);
    }
    if (!changes) break;
    let x = 0;
    let black = false;
    const row = y * rowBytes;
    for (const c of [...changes, width]) {
      if (black) for (let k = x; k < c && k < width; k++) out[row + (k >> 3)] ^= 0x80 >> (k & 7);
      x = Math.max(x, c);
      black = !black;
    }
    ref = changes;
  }
  return out;
}
