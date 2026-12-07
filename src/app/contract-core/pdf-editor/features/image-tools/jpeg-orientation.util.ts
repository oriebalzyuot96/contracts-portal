/** Camera orientation (EXIF tag 0x0112) of a JPEG: 1 is upright; 2 to 8 are turns and mirrors. */
export function readJpegOrientation(bytes: Uint8Array): number {
  if (bytes.length < 4 || bytes[0] !== 0xff || bytes[1] !== 0xd8) return 1;
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) return 1;
    const marker = bytes[at + 1];
    if (marker === 0xff) {
      at++;
      continue;
    }
    if (marker === 0xda || marker === 0xd9) return 1;
    const length = (bytes[at + 2] << 8) | bytes[at + 3];
    if (length < 2) return 1;
    if (marker === 0xe1) {
      const orientation = orientationOfExif(bytes.subarray(at + 4, at + 2 + length));
      if (orientation) return orientation;
    }
    at += 2 + length;
  }
  return 1;
}

function orientationOfExif(segment: Uint8Array): number {
  const header = String.fromCharCode(...segment.subarray(0, 4));
  if (header !== 'Exif' || segment.length < 14) return 0;
  const tiff = segment.subarray(6);
  const little = tiff[0] === 0x49;
  if (!little && tiff[0] !== 0x4d) return 0;
  const view = new DataView(tiff.buffer, tiff.byteOffset, tiff.byteLength);
  const ifd = view.getUint32(4, little);
  if (ifd + 2 > tiff.length) return 0;
  const entries = view.getUint16(ifd, little);
  for (let index = 0; index < entries; index++) {
    const entry = ifd + 2 + index * 12;
    if (entry + 12 > tiff.length) return 0;
    if (view.getUint16(entry, little) === 0x0112) {
      const value = view.getUint16(entry + 8, little);
      return value >= 1 && value <= 8 ? value : 0;
    }
  }
  return 0;
}

/**
 * The clockwise turn that shows an orientation upright, and whether it also needs a mirror (which
 * a page cannot draw without redrawing the pixels).
 */
export function orientationTurns(orientation: number): {
  turns: 0 | 90 | 180 | 270;
  mirrored: boolean;
} {
  switch (orientation) {
    case 2:
      return { turns: 0, mirrored: true };
    case 3:
      return { turns: 180, mirrored: false };
    case 4:
      return { turns: 180, mirrored: true };
    case 5:
      return { turns: 90, mirrored: true };
    case 6:
      return { turns: 90, mirrored: false };
    case 7:
      return { turns: 270, mirrored: true };
    case 8:
      return { turns: 270, mirrored: false };
    default:
      return { turns: 0, mirrored: false };
  }
}
