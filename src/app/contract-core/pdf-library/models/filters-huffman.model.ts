/** Canonical Huffman table as a single lookup: entry = symbol << 4 | code length, indexed by reversed code bits. */
export interface Huffman {
  table: Int32Array;
  bits: number;
}
