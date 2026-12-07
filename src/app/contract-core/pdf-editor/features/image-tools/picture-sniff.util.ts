import { PictureSource } from '../../enums/image-tools-picture-source.enum';

const ASCII = (bytes: Uint8Array, from: number, to: number): string =>
  String.fromCharCode(...bytes.subarray(from, to));

/** The kind of picture file the bytes are, from their first bytes; null for anything else. */
export function sniffPicture(bytes: Uint8Array): PictureSource | null {
  if (bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff)
    return PictureSource.Jpeg;
  if (bytes.length >= 8 && bytes[0] === 0x89 && ASCII(bytes, 1, 4) === 'PNG')
    return PictureSource.Png;
  if (bytes.length >= 12 && ASCII(bytes, 0, 4) === 'RIFF' && ASCII(bytes, 8, 12) === 'WEBP')
    return PictureSource.Webp;
  return null;
}

/** A PNG's pixel size from its header; null when the bytes are not one. */
export function readPngSize(bytes: Uint8Array): { width: number; height: number } | null {
  if (sniffPicture(bytes) !== PictureSource.Png || bytes.length < 24) return null;
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const width = view.getUint32(16);
  const height = view.getUint32(20);
  return width > 0 && height > 0 ? { width, height } : null;
}
