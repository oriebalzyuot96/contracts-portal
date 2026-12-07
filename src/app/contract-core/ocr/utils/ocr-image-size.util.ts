import { OcrImageFormat } from '../enums/ocr-image-format.enum';
import type { OcrImageInfo } from '../models/ocr-image-info.model';
import { sniffImageFormat } from './ocr-image-sniff.util';

type SizeReader = (bytes: Uint8Array) => [number, number] | null;

const u16be = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
const u32be = (b: Uint8Array, o: number) => ((b[o] << 24) | (b[o + 1] << 16) | (b[o + 2] << 8) | b[o + 3]) >>> 0;
const u16le = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8);
const u24le = (b: Uint8Array, o: number) => b[o] | (b[o + 1] << 8) | (b[o + 2] << 16);
const u32le = (b: Uint8Array, o: number) => (b[o] | (b[o + 1] << 8) | (b[o + 2] << 16) | (b[o + 3] << 24)) >>> 0;

const pngSize: SizeReader = b => (b.length >= 24 ? [u32be(b, 16), u32be(b, 20)] : null);

/** Walks the JPEG segments to the first start-of-frame marker. Linear in the header bytes. */
const jpegSize: SizeReader = b => {
  let offset = 2;
  while (offset + 9 < b.length) {
    if (b[offset] !== 0xff) return null;
    const marker = b[offset + 1];
    if (marker === 0xff) {
      offset++;
      continue;
    }
    const isFrame = marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
    if (isFrame) return [u16be(b, offset + 7), u16be(b, offset + 5)];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) offset += 2;
    else offset += 2 + u16be(b, offset + 2);
  }
  return null;
};

const webpSize: SizeReader = b => {
  if (b.length < 30) return null;
  const kind = String.fromCharCode(b[12], b[13], b[14], b[15]);
  if (kind === 'VP8X') return [u24le(b, 24) + 1, u24le(b, 27) + 1];
  if (kind === 'VP8 ') return [u16le(b, 26) & 0x3fff, u16le(b, 28) & 0x3fff];
  if (kind === 'VP8L') {
    const bits = u32le(b, 21);
    return [(bits & 0x3fff) + 1, ((bits >>> 14) & 0x3fff) + 1];
  }
  return null;
};

const bmpSize: SizeReader = b => (b.length >= 26 ? [u32le(b, 18), Math.abs(u32le(b, 22) | 0)] : null);
const gifSize: SizeReader = b => (b.length >= 10 ? [u16le(b, 6), u16le(b, 8)] : null);

const READERS: Partial<Record<OcrImageFormat, SizeReader>> = {
  [OcrImageFormat.Png]: pngSize,
  [OcrImageFormat.Jpeg]: jpegSize,
  [OcrImageFormat.Webp]: webpSize,
  [OcrImageFormat.Bmp]: bmpSize,
  [OcrImageFormat.Gif]: gifSize,
};

/** Reads a picture's size from its header without decoding it; null when the header is damaged. */
export function readImageInfo(bytes: Uint8Array): OcrImageInfo | null {
  const format = sniffImageFormat(bytes);
  if (!format) return null;
  const size = READERS[format]?.(bytes);
  if (!size) return format === OcrImageFormat.Tiff ? { format, width: 0, height: 0 } : null;
  return { format, width: size[0], height: size[1] };
}
