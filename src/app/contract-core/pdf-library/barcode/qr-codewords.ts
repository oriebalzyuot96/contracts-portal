/** From payload bytes to the final codeword sequence: byte-mode segment, padding, blocks, interleaving. */
import type { QrErrorCorrection } from '../enums/barcode-qr-error-correction.enum';
import { blockLayout, byteCountBits } from './qr-tables';
import { rsEncode } from './reed-solomon';

const BYTE_MODE = 0b0100;
const PAD_CODEWORDS = [0xec, 0x11] as const;

/**
 * The data codewords of a byte-mode symbol: mode indicator, character count, the bytes, a
 * terminator of up to four zero bits, zero bits to the codeword boundary, then pad codewords.
 * The payload must fit; the caller picks the version.
 */
export function dataCodewords(
  payload: Uint8Array,
  version: number,
  level: QrErrorCorrection
): Uint8Array {
  const capacity = blockLayout(version, level).dataCodewords;
  const headerBits = 4 + byteCountBits(version);
  if (headerBits + payload.length * 8 > capacity * 8)
    throw new RangeError(`Payload of ${payload.length} bytes does not fit version ${version}`);
  const out = new Uint8Array(capacity);
  let bitLength = 0;
  const append = (value: number, bits: number): void => {
    for (let i = bits - 1; i >= 0; i--, bitLength++)
      if ((value >>> i) & 1) out[bitLength >>> 3] |= 0x80 >>> (bitLength & 7);
  };
  append(BYTE_MODE, 4);
  append(payload.length, byteCountBits(version));
  for (const byte of payload) append(byte, 8);
  bitLength = Math.min(capacity * 8, bitLength + 4);
  let used = Math.ceil(bitLength / 8);
  for (let pad = 0; used < capacity; pad ^= 1) out[used++] = PAD_CODEWORDS[pad];
  return out;
}

/**
 * Splits the data codewords into blocks, adds error correction to each, and interleaves: the
 * first codeword of every block, then the second, and so on, data first and error correction after.
 */
export function interleaveBlocks(
  data: Uint8Array,
  version: number,
  level: QrErrorCorrection
): Uint8Array {
  const layout = blockLayout(version, level);
  if (data.length !== layout.dataCodewords)
    throw new RangeError(`Expected ${layout.dataCodewords} data codewords, got ${data.length}`);
  const dataBlocks: Uint8Array[] = [];
  const eccBlocks: Uint8Array[] = [];
  for (let block = 0, offset = 0; block < layout.blocks; block++) {
    const length = layout.shortDataLength + (block < layout.shortBlocks ? 0 : 1);
    const slice = data.subarray(offset, offset + length);
    offset += length;
    dataBlocks.push(slice);
    eccBlocks.push(rsEncode(slice, layout.eccPerBlock));
  }
  const out = new Uint8Array(layout.totalCodewords);
  let at = 0;
  for (let i = 0; i <= layout.shortDataLength; i++)
    for (const block of dataBlocks) if (i < block.length) out[at++] = block[i];
  for (let i = 0; i < layout.eccPerBlock; i++) for (const block of eccBlocks) out[at++] = block[i];
  return out;
}
