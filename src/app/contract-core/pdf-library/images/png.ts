/**
 * PNG decoding for embedding as PDF images: every colour type and bit depth, Adam7 interlacing,
 * palettes and transparency (alpha channel or tRNS) as a separate soft mask. Non-interlaced
 * opaque greyscale, RGB and palette images skip decoding: their compressed rows go into the PDF
 * as they are, with the PNG predictor named in the stream's parameters.
 */
import { ImageColorSpace } from '../enums/image-color-space.enum';
import { PdfLimitError, PdfParseError } from '../errors';
import { unfilterRow } from '../filters/codecs';
import { inflate } from '../filters/flate';
import type { PngHeader, PngImageData, PngInfo } from '../types/images.types';

const SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
/** Largest image accepted, in pixels (a 16k x 16k page scan). */
const MAX_PIXELS = 64 * 1024 * 1024;

const CHANNELS: Readonly<Record<number, number>> = { 0: 1, 2: 3, 3: 1, 4: 2, 6: 4 };
const channels = (colorType: number) => CHANNELS[colorType] ?? 0;

export function readPngInfo(bytes: Uint8Array): PngInfo {
  if (bytes.length < 8 || SIGNATURE.some((b, i) => bytes[i] !== b))
    throw new PdfParseError('Not a PNG file');
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let pos = 8;
  let header: PngHeader | null = null;
  let palette: Uint8Array | null = null;
  let transparency: Uint8Array | null = null;
  const idat: Uint8Array[] = [];
  let idatLength = 0;
  while (pos + 8 <= bytes.length) {
    const length = view.getUint32(pos);
    const type = String.fromCharCode(
      bytes[pos + 4],
      bytes[pos + 5],
      bytes[pos + 6],
      bytes[pos + 7]
    );
    const data = bytes.subarray(pos + 8, Math.min(bytes.length, pos + 8 + length));
    pos += 12 + length;
    if (type === 'IHDR' && data.length >= 13) {
      const dv = new DataView(data.buffer, data.byteOffset, data.byteLength);
      header = {
        width: dv.getUint32(0),
        height: dv.getUint32(4),
        bitDepth: data[8],
        colorType: data[9],
        interlaced: data[12] === 1,
      };
    } else if (type === 'PLTE') palette = data;
    else if (type === 'tRNS') transparency = data;
    else if (type === 'IDAT') {
      idat.push(data);
      idatLength += data.length;
    } else if (type === 'IEND') break;
  }
  if (!header || !header.width || !header.height)
    throw new PdfParseError('PNG without a valid header');
  if (header.width * header.height > MAX_PIXELS) throw new PdfLimitError('PNG is too large');
  const allowed: Record<number, number[]> = {
    0: [1, 2, 4, 8, 16],
    2: [8, 16],
    3: [1, 2, 4, 8],
    4: [8, 16],
    6: [8, 16],
  };
  if (!allowed[header.colorType]?.includes(header.bitDepth))
    throw new PdfParseError('Unsupported PNG colour type or bit depth');
  if (header.colorType === 3 && !palette) throw new PdfParseError('Palette PNG without a palette');
  const joined = new Uint8Array(idatLength);
  let at = 0;
  for (const part of idat) {
    joined.set(part, at);
    at += part.length;
  }
  return { ...header, palette, transparency, idat: joined };
}

const ADAM7 = [
  [0, 0, 8, 8],
  [4, 0, 8, 8],
  [0, 4, 4, 8],
  [2, 0, 4, 4],
  [0, 2, 2, 4],
  [1, 0, 2, 2],
  [0, 1, 1, 2],
] as const;

/** Unfiltered rows of the full image (interlaced passes put in place), `rowBytes` each. */
function unfilterImage(info: PngInfo, raw: Uint8Array): { rows: Uint8Array; rowBytes: number } {
  const bitsPerPixel = channels(info.colorType) * info.bitDepth;
  const bpp = Math.max(1, bitsPerPixel >> 3);
  const rowBytes = Math.ceil((info.width * bitsPerPixel) / 8);
  const rows = new Uint8Array(rowBytes * info.height);
  if (!info.interlaced) {
    let prev = new Uint8Array(rowBytes);
    for (let y = 0; y < info.height; y++) {
      const start = y * (rowBytes + 1);
      if (start >= raw.length) break;
      const dst = rows.subarray(y * rowBytes, (y + 1) * rowBytes);
      unfilterRow(raw[start], raw.subarray(start + 1, start + 1 + rowBytes), dst, prev, bpp);
      prev = dst;
    }
    return { rows, rowBytes };
  }
  let offset = 0;
  for (const [x0, y0, dx, dy] of ADAM7) {
    const passWidth = Math.ceil((info.width - x0) / dx);
    const passHeight = Math.ceil((info.height - y0) / dy);
    if (passWidth <= 0 || passHeight <= 0) continue;
    const passRowBytes = Math.ceil((passWidth * bitsPerPixel) / 8);
    let prev = new Uint8Array(passRowBytes);
    for (let py = 0; py < passHeight; py++) {
      const start = offset + py * (passRowBytes + 1);
      const line = new Uint8Array(passRowBytes);
      if (start < raw.length)
        unfilterRow(raw[start], raw.subarray(start + 1, start + 1 + passRowBytes), line, prev, bpp);
      prev = line;
      const y = y0 + py * dy;
      for (let px = 0; px < passWidth; px++) {
        const x = x0 + px * dx;
        if (bitsPerPixel >= 8) {
          rows.set(line.subarray(px * bpp, px * bpp + bpp), y * rowBytes + x * bpp);
        } else {
          const bit = px * bitsPerPixel;
          const value =
            (line[bit >> 3] >> (8 - bitsPerPixel - (bit & 7))) & ((1 << bitsPerPixel) - 1);
          const target = x * bitsPerPixel;
          rows[y * rowBytes + (target >> 3)] |= value << (8 - bitsPerPixel - (target & 7));
        }
      }
    }
    offset += passHeight * (passRowBytes + 1);
  }
  return { rows, rowBytes };
}

/** Sample `i` of a row as an integer of `depth` bits. */
function sample(row: Uint8Array, index: number, depth: number): number {
  if (depth === 8) return row[index];
  if (depth === 16) return (row[index * 2] << 8) | row[index * 2 + 1];
  const bit = index * depth;
  return (row[bit >> 3] >> (8 - depth - (bit & 7))) & ((1 << depth) - 1);
}

export async function decodePng(bytes: Uint8Array): Promise<PngImageData> {
  const info = readPngInfo(bytes);
  const { width, height, bitDepth, colorType } = info;
  const hasTrns = !!info.transparency && info.transparency.length > 0;
  if (!info.interlaced && (colorType === 0 || colorType === 2 || colorType === 3) && !hasTrns) {
    return {
      width,
      height,
      colorSpace:
        colorType === 3
          ? { indexed: info.palette!, hival: info.palette!.length / 3 - 1 }
          : colorType === 0
            ? ImageColorSpace.DeviceGray
            : ImageColorSpace.DeviceRgb,
      bitsPerComponent: bitDepth,
      samples: info.idat,
      predictor: { colors: channels(colorType), columns: width },
      alpha: null,
    };
  }
  const bitsPerPixel = channels(colorType) * bitDepth;
  const expected =
    (Math.ceil((width * bitsPerPixel) / 8) + 1) * height + (info.interlaced ? height * 7 + 64 : 0);
  const raw = await inflate(info.idat, expected + 1024);
  const { rows, rowBytes } = unfilterImage(info, raw);
  const pixels = width * height;
  let alpha: Uint8Array | null = null;
  let opaque = true;
  const setAlpha = (i: number, value: number) => {
    if (value !== 255) {
      alpha ??= new Uint8Array(pixels).fill(255);
      opaque = false;
    }
    if (alpha) alpha[i] = value;
  };
  if (colorType === 3) {
    const trns = info.transparency;
    const indices = rows;
    if (trns) {
      for (let y = 0; y < height; y++) {
        const row = indices.subarray(y * rowBytes, (y + 1) * rowBytes);
        for (let x = 0; x < width; x++) {
          const index = sample(row, x, bitDepth);
          setAlpha(y * width + x, index < trns.length ? trns[index] : 255);
        }
      }
    }
    return {
      width,
      height,
      colorSpace: { indexed: info.palette!, hival: info.palette!.length / 3 - 1 },
      bitsPerComponent: bitDepth,
      samples: indices,
      predictor: null,
      alpha: opaque ? null : alpha,
    };
  }
  const color = colorType === 0 || colorType === 4 ? 1 : 3;
  const samples = new Uint8Array(pixels * color);
  const max = (1 << bitDepth) - 1;
  const key = hasTrns && (colorType === 0 || colorType === 2) ? info.transparency! : null;
  const keyValues = key
    ? Array.from({ length: color }, (_, c) => (key[c * 2] << 8) | key[c * 2 + 1])
    : null;
  const perPixel = channels(colorType);
  for (let y = 0; y < height; y++) {
    const row = rows.subarray(y * rowBytes, (y + 1) * rowBytes);
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      let matchesKey = !!keyValues;
      for (let c = 0; c < color; c++) {
        const value = sample(row, x * perPixel + c, bitDepth);
        if (keyValues && value !== keyValues[c]) matchesKey = false;
        samples[i * color + c] =
          bitDepth === 16 ? value >> 8 : bitDepth === 8 ? value : Math.round((value * 255) / max);
      }
      if (colorType === 4 || colorType === 6) {
        const a = sample(row, x * perPixel + color, bitDepth);
        setAlpha(i, bitDepth === 16 ? a >> 8 : a);
      } else if (matchesKey) {
        setAlpha(i, 0);
      }
    }
  }
  return {
    width,
    height,
    colorSpace: color === 1 ? ImageColorSpace.DeviceGray : ImageColorSpace.DeviceRgb,
    bitsPerComponent: 8,
    samples,
    predictor: null,
    alpha: opaque ? null : alpha,
  };
}
