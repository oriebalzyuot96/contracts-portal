import { OcrImageFormat } from '../enums/ocr-image-format.enum';

const startsWith = (bytes: Uint8Array, signature: readonly number[], offset = 0): boolean =>
  bytes.length >= offset + signature.length && signature.every((value, index) => bytes[offset + index] === value);

const ascii = (bytes: Uint8Array, offset: number, text: string): boolean =>
  startsWith(bytes, Array.from(text, char => char.charCodeAt(0)), offset);

/** Names a picture format by its first bytes only; the file name and declared type are never trusted. */
export function sniffImageFormat(bytes: Uint8Array): OcrImageFormat | null {
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return OcrImageFormat.Png;
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return OcrImageFormat.Jpeg;
  if (ascii(bytes, 0, 'RIFF') && ascii(bytes, 8, 'WEBP')) return OcrImageFormat.Webp;
  if (ascii(bytes, 0, 'GIF87a') || ascii(bytes, 0, 'GIF89a')) return OcrImageFormat.Gif;
  if (ascii(bytes, 0, 'BM')) return OcrImageFormat.Bmp;
  if (startsWith(bytes, [0x49, 0x49, 0x2a, 0x00]) || startsWith(bytes, [0x4d, 0x4d, 0x00, 0x2a])) return OcrImageFormat.Tiff;
  return null;
}
