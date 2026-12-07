import { StampImageKind } from '../../enums/page-stamps-stamp-image-kind.enum';
import type { ImageDimensions } from '../../types/page-stamps.types';

const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
const JPEG_START = 0xd8;
const JPEG_MARKER = 0xff;

function isStartOfFrame(marker: number): boolean {
  return marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc;
}

/** The kind and pixel size of a PNG or JPEG, read from its header; null for anything else. */
export function readImageDimensions(bytes: Uint8Array): ImageDimensions | null {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  if (bytes.length >= 24 && PNG_SIGNATURE.every((value, index) => bytes[index] === value)) {
    return { kind: StampImageKind.Png, width: view.getUint32(16), height: view.getUint32(20) };
  }
  if (bytes.length < 4 || bytes[0] !== JPEG_MARKER || bytes[1] !== JPEG_START) return null;
  let offset = 2;
  while (offset + 9 < bytes.length) {
    if (bytes[offset] !== JPEG_MARKER) return null;
    const marker = bytes[offset + 1];
    const length = view.getUint16(offset + 2);
    if (isStartOfFrame(marker)) {
      return {
        kind: StampImageKind.Jpeg,
        width: view.getUint16(offset + 7),
        height: view.getUint16(offset + 5),
      };
    }
    offset += 2 + length;
  }
  return null;
}
