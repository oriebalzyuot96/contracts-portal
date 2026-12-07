/**
 * JPEG headers, for embedding a JPEG as it is (DCTDecode): size, components and precision from the
 * frame header, and the Adobe APP14 marker that says CMYK samples are stored inverted.
 */
import { ImageColorSpace } from '../enums/image-color-space.enum';
import { PdfParseError } from '../errors';
import type { JpegInfo } from '../types/images.types';

const SOF_MARKERS = new Set([
  0xc0, 0xc1, 0xc2, 0xc3, 0xc5, 0xc6, 0xc7, 0xc9, 0xca, 0xcb, 0xcd, 0xce, 0xcf,
]);

export function readJpegInfo(bytes: Uint8Array): JpegInfo {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new PdfParseError('Not a JPEG file');
  let pos = 2;
  let adobe = false;
  while (pos + 4 <= bytes.length) {
    if (bytes[pos] !== 0xff) {
      pos++;
      continue;
    }
    const marker = bytes[pos + 1];
    if (marker === 0xff) {
      pos++;
      continue;
    }
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) {
      pos += 2;
      continue;
    }
    const length = (bytes[pos + 2] << 8) | bytes[pos + 3];
    if (length < 2) break;
    const segment = bytes.subarray(pos + 4, pos + 2 + length);
    if (marker === 0xee && String.fromCharCode(...segment.subarray(0, 5)) === 'Adobe') adobe = true;
    if (SOF_MARKERS.has(marker) && segment.length >= 6) {
      const bitsPerComponent = segment[0];
      const height = (segment[1] << 8) | segment[2];
      const width = (segment[3] << 8) | segment[4];
      const components = segment[5];
      if (!width || !height) throw new PdfParseError('JPEG without a size in its frame header');
      if (components !== 1 && components !== 3 && components !== 4)
        throw new PdfParseError(`JPEG with ${components} components`);
      for (let p = pos + 2 + length; !adobe && p + 4 < Math.min(bytes.length, pos + 65536); ) {
        if (bytes[p] !== 0xff) break;
        const m = bytes[p + 1];
        const len = (bytes[p + 2] << 8) | bytes[p + 3];
        if (m === 0xee && String.fromCharCode(...bytes.subarray(p + 4, p + 9)) === 'Adobe')
          adobe = true;
        if (m === 0xda) break;
        p += 2 + len;
      }
      return {
        width,
        height,
        bitsPerComponent,
        components,
        colorSpace:
          components === 1
            ? ImageColorSpace.DeviceGray
            : components === 3
              ? ImageColorSpace.DeviceRgb
              : ImageColorSpace.DeviceCmyk,
        invertedCmyk: components === 4 && adobe,
      };
    }
    if (marker === 0xda || marker === 0xd9) break;
    pos += 2 + length;
  }
  throw new PdfParseError('JPEG without a frame header');
}
