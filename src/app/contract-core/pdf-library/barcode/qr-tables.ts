/** Sizes and block structure of the 40 QR versions (ISO/IEC 18004, tables 1, 7 and 9, annex E). */
import { QrErrorCorrection } from '../enums/barcode-qr-error-correction.enum';
import { QR_LIMITS } from '../constants/barcode.constants';
import type { QrBlockLayout } from '../types/barcode-qr.types';

/** Error correction codewords in each block, by version (index 0 is version 1). */
const ECC_PER_BLOCK: Readonly<Record<QrErrorCorrection, readonly number[]>> = {
  [QrErrorCorrection.Low]: [
    7, 10, 15, 20, 26, 18, 20, 24, 30, 18, 20, 24, 26, 30, 22, 24, 28, 30, 28, 28, 28, 28, 30, 30,
    26, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
  ],
  [QrErrorCorrection.Medium]: [
    10, 16, 26, 18, 24, 16, 18, 22, 22, 26, 30, 22, 22, 24, 24, 28, 28, 26, 26, 26, 26, 28, 28, 28,
    28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28, 28,
  ],
  [QrErrorCorrection.Quartile]: [
    13, 22, 18, 26, 18, 24, 18, 22, 20, 24, 28, 26, 24, 20, 30, 24, 28, 28, 26, 30, 28, 30, 30, 30,
    30, 28, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
  ],
  [QrErrorCorrection.High]: [
    17, 28, 22, 16, 22, 28, 26, 26, 24, 28, 24, 28, 22, 24, 24, 30, 28, 28, 26, 28, 30, 24, 30, 30,
    30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30, 30,
  ],
};

/** Reed-Solomon blocks, by version (index 0 is version 1). */
const BLOCKS: Readonly<Record<QrErrorCorrection, readonly number[]>> = {
  [QrErrorCorrection.Low]: [
    1, 1, 1, 1, 1, 2, 2, 2, 2, 4, 4, 4, 4, 4, 6, 6, 6, 6, 7, 8, 8, 9, 9, 10, 12, 12, 12, 13, 14, 15,
    16, 17, 18, 19, 19, 20, 21, 22, 24, 25,
  ],
  [QrErrorCorrection.Medium]: [
    1, 1, 1, 2, 2, 4, 4, 4, 5, 5, 5, 8, 9, 9, 10, 10, 11, 13, 14, 16, 17, 17, 18, 20, 21, 23, 25,
    26, 28, 29, 31, 33, 35, 37, 38, 40, 43, 45, 47, 49,
  ],
  [QrErrorCorrection.Quartile]: [
    1, 1, 2, 2, 4, 4, 6, 6, 8, 8, 8, 10, 12, 16, 12, 17, 16, 18, 21, 20, 23, 23, 25, 27, 29, 34, 34,
    35, 38, 40, 43, 45, 48, 51, 53, 56, 59, 62, 65, 68,
  ],
  [QrErrorCorrection.High]: [
    1, 1, 2, 4, 4, 4, 5, 6, 8, 8, 11, 11, 16, 16, 18, 16, 19, 21, 25, 25, 25, 34, 30, 32, 35, 37,
    40, 42, 45, 48, 51, 54, 57, 60, 63, 66, 70, 74, 77, 81,
  ],
};

export const isQrVersion = (version: number): boolean =>
  Number.isInteger(version) && version >= QR_LIMITS.minVersion && version <= QR_LIMITS.maxVersion;

/** Modules per side. */
export const qrSize = (version: number): number => 17 + 4 * version;

/** Centre coordinates of the alignment patterns, the same for rows and columns; none in version 1. */
export function alignmentPositions(version: number): number[] {
  if (version === 1) return [];
  const count = Math.floor(version / 7) + 2;
  const step = version === 32 ? 26 : Math.ceil((version * 4 + 4) / (count * 2 - 2)) * 2;
  const positions = [6];
  for (let pos = qrSize(version) - 7; positions.length < count; pos -= step)
    positions.splice(1, 0, pos);
  return positions;
}

/** Modules left for data and error correction once every function pattern is placed. */
export function rawDataModules(version: number): number {
  let modules = (16 * version + 128) * version + 64;
  if (version >= 2) {
    const count = Math.floor(version / 7) + 2;
    modules -= (25 * count - 10) * count - 55;
    if (version >= 7) modules -= 36;
  }
  return modules;
}

/** Bits left over after the last codeword, placed as zeros. */
export const remainderBits = (version: number): number => rawDataModules(version) % 8;

export function blockLayout(version: number, level: QrErrorCorrection): QrBlockLayout {
  const totalCodewords = Math.floor(rawDataModules(version) / 8);
  const blocks = BLOCKS[level][version - 1];
  const eccPerBlock = ECC_PER_BLOCK[level][version - 1];
  return {
    totalCodewords,
    dataCodewords: totalCodewords - blocks * eccPerBlock,
    blocks,
    eccPerBlock,
    shortBlocks: blocks - (totalCodewords % blocks),
    shortDataLength: Math.floor(totalCodewords / blocks) - eccPerBlock,
  };
}

/** Bits of the byte-mode character count: 8 up to version 9, 16 above. */
export const byteCountBits = (version: number): number => (version <= 9 ? 8 : 16);

/** Bytes of payload a byte-mode symbol holds. */
export function byteCapacity(version: number, level: QrErrorCorrection): number {
  const bits = blockLayout(version, level).dataCodewords * 8 - 4 - byteCountBits(version);
  return Math.floor(bits / 8);
}
