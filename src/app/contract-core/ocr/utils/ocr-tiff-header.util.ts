import {
  TIFF_MAX_ENTRIES,
  TIFF_MAX_VALUES,
  TIFF_TAG_BITS,
  TIFF_TAG_COLOUR_MAP,
  TIFF_TAG_COMPRESSION,
  TIFF_TAG_HEIGHT,
  TIFF_TAG_PHOTOMETRIC,
  TIFF_TAG_PLANAR,
  TIFF_TAG_ROWS_PER_STRIP,
  TIFF_TAG_SAMPLES,
  TIFF_TAG_STRIP_COUNTS,
  TIFF_TAG_STRIP_OFFSETS,
  TIFF_TAG_WIDTH,
  TIFF_TYPE_SIZE,
} from '../constants/ocr-tiff.constants';
import type { OcrTiffHeader } from '../models/ocr-tiff-header.model';

interface Entry {
  readonly type: number;
  readonly count: number;
  readonly at: number;
}

/** The numbers of one directory entry; a value stored in the entry itself or at an offset. Bounds-checked. */
function values(view: DataView, little: boolean, entry: Entry): number[] {
  const size = TIFF_TYPE_SIZE[entry.type];
  if (!size || size > 4 || entry.count <= 0) return [];
  const count = Math.min(entry.count, TIFF_MAX_VALUES);
  const start = size * entry.count <= 4 ? entry.at + 8 : view.getUint32(entry.at + 8, little);
  if (start + size * count > view.byteLength) return [];
  const out: number[] = new Array(count);
  for (let i = 0; i < count; i++) {
    const offset = start + i * size;
    out[i] = size === 1 ? view.getUint8(offset) : size === 2 ? view.getUint16(offset, little) : view.getUint32(offset, little);
  }
  return out;
}

/**
 * Reads the first directory of a TIFF file. Null when the file is not a well-formed TIFF. Every
 * offset is checked against the file length; no value list is longer than TIFF_MAX_VALUES.
 */
export function readTiffHeader(bytes: Uint8Array): OcrTiffHeader | null {
  if (bytes.length < 16) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const little = bytes[0] === 0x49;
  if (view.getUint16(2, little) !== 42) return null;
  const directory = view.getUint32(4, little);
  if (directory + 2 > bytes.length) return null;
  const entries = Math.min(view.getUint16(directory, little), TIFF_MAX_ENTRIES);
  const found = new Map<number, Entry>();
  for (let i = 0; i < entries; i++) {
    const at = directory + 2 + i * 12;
    if (at + 12 > bytes.length) return null;
    found.set(view.getUint16(at, little), { type: view.getUint16(at + 2, little), count: view.getUint32(at + 4, little), at });
  }
  const list = (tag: number): number[] => {
    const entry = found.get(tag);
    return entry ? values(view, little, entry) : [];
  };
  const one = (tag: number, fallback: number): number => list(tag)[0] ?? fallback;
  const width = one(TIFF_TAG_WIDTH, 0);
  const height = one(TIFF_TAG_HEIGHT, 0);
  if (width < 1 || height < 1) return null;
  return {
    width,
    height,
    bits: one(TIFF_TAG_BITS, 1),
    compression: one(TIFF_TAG_COMPRESSION, 1),
    photometric: one(TIFF_TAG_PHOTOMETRIC, 1),
    samples: one(TIFF_TAG_SAMPLES, 1),
    rowsPerStrip: Math.min(one(TIFF_TAG_ROWS_PER_STRIP, height), height),
    planar: one(TIFF_TAG_PLANAR, 1),
    stripOffsets: list(TIFF_TAG_STRIP_OFFSETS),
    stripCounts: list(TIFF_TAG_STRIP_COUNTS),
    colourMap: list(TIFF_TAG_COLOUR_MAP),
  };
}
