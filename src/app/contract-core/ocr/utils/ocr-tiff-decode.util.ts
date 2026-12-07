import {
  TIFF_COMPRESSION_NONE,
  TIFF_COMPRESSION_PACKBITS,
  TIFF_PHOTOMETRIC_BLACK_IS_ZERO,
  TIFF_PHOTOMETRIC_PALETTE,
  TIFF_PHOTOMETRIC_RGB,
  TIFF_PHOTOMETRIC_WHITE_IS_ZERO,
} from '../constants/ocr-tiff.constants';
import type { OcrImage } from '../models/ocr-image.model';
import type { OcrTiffHeader } from '../models/ocr-tiff-header.model';
import { unpackBits } from './ocr-packbits.util';
import { readTiffHeader } from './ocr-tiff-header.util';

const isRgb = (header: OcrTiffHeader): boolean => header.photometric === TIFF_PHOTOMETRIC_RGB;

/** True for the files the decoder reads: one plane, no or PackBits coding, grey or palette at 1, 4 or 8 bits, or 8-bit RGB. */
export function isTiffSupported(header: OcrTiffHeader): boolean {
  const coded = header.compression === TIFF_COMPRESSION_NONE || header.compression === TIFF_COMPRESSION_PACKBITS;
  const depth = isRgb(header) ? header.bits === 8 && header.samples >= 3 : [1, 4, 8].includes(header.bits);
  const known = [TIFF_PHOTOMETRIC_WHITE_IS_ZERO, TIFF_PHOTOMETRIC_BLACK_IS_ZERO, TIFF_PHOTOMETRIC_RGB, TIFF_PHOTOMETRIC_PALETTE].includes(header.photometric);
  const paletteOk = header.photometric !== TIFF_PHOTOMETRIC_PALETTE || header.colourMap.length >= 3 * (1 << header.bits);
  const strips = header.stripOffsets.length > 0 && header.stripOffsets.length === header.stripCounts.length;
  return coded && depth && known && paletteOk && strips && header.planar === 1;
}

function paint(header: OcrTiffHeader, row: Uint8Array, out: Uint8ClampedArray, first: number): void {
  const { width, bits, photometric, samples, colourMap } = header;
  const perByte = 8 / bits;
  for (let x = 0; x < width; x++) {
    let r: number;
    let g: number;
    let b: number;
    if (isRgb(header)) {
      r = row[x * samples];
      g = row[x * samples + 1];
      b = row[x * samples + 2];
    } else {
      const raw = (row[Math.floor(x / perByte)] >> (8 - bits - (x % perByte) * bits)) & ((1 << bits) - 1);
      if (photometric === TIFF_PHOTOMETRIC_PALETTE) {
        const size = 1 << bits;
        r = colourMap[raw] >> 8;
        g = colourMap[size + raw] >> 8;
        b = colourMap[2 * size + raw] >> 8;
      } else {
        const level = Math.round((raw * 255) / ((1 << bits) - 1));
        r = g = b = photometric === TIFF_PHOTOMETRIC_WHITE_IS_ZERO ? 255 - level : level;
      }
    }
    const p = (first + x) * 4;
    out[p] = r;
    out[p + 1] = g;
    out[p + 2] = b;
    out[p + 3] = 255;
  }
}

/**
 * Decodes the first image of a baseline TIFF into pixels. Null when the file is malformed or uses
 * something the decoder does not read (the caller then says the format is not supported). Strip
 * offsets and sizes are checked against the file, and the caller has limited the picture size from
 * the header first. One pass over the strips.
 */
export function decodeTiff(bytes: Uint8Array): OcrImage | null {
  const header = readTiffHeader(bytes);
  if (!header || !isTiffSupported(header)) return null;
  const { width, height, rowsPerStrip } = header;
  const rowBytes = isRgb(header) ? width * header.samples : Math.ceil((width * header.bits) / 8);
  const data = new Uint8ClampedArray(width * height * 4);
  let y = 0;
  for (let strip = 0; strip < header.stripOffsets.length && y < height; strip++) {
    const start = header.stripOffsets[strip];
    const end = start + header.stripCounts[strip];
    if (start >= bytes.length || end > bytes.length) return null;
    const rows = Math.min(rowsPerStrip, height - y);
    const raw = bytes.subarray(start, end);
    const plain = header.compression === TIFF_COMPRESSION_PACKBITS ? unpackBits(raw, rows * rowBytes) : raw;
    if (plain.length < rows * rowBytes) return null;
    for (let r = 0; r < rows; r++) paint(header, plain.subarray(r * rowBytes, (r + 1) * rowBytes), data, (y + r) * width);
    y += rows;
  }
  return y === height ? { width, height, data } : null;
}
