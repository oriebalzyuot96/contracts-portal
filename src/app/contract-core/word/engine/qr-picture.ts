/**
 * A QR code as a PNG picture: the symbol from the PDF library's encoder, drawn black on white
 * with a four-module quiet zone, written as an 8-bit grey image with stored (uncompressed) deflate
 * blocks, so no canvas is needed.
 */
import { encodeQr } from '@contract-core/pdf-library/barcode';

const QUIET_MODULES = 4;
const STORED_MAX = 65535;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

const CRC_TABLE = (() => {
  const table = new Uint32Array(256);
  for (let n = 0; n < 256; n++) {
    let c = n;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    table[n] = c >>> 0;
  }
  return table;
})();

function crc32(bytes: Uint8Array): number {
  let c = 0xffffffff;
  for (const b of bytes) c = CRC_TABLE[(c ^ b) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function adler32(bytes: Uint8Array): number {
  let a = 1;
  let b = 0;
  for (const v of bytes) {
    a = (a + v) % 65521;
    b = (b + a) % 65521;
  }
  return ((b << 16) | a) >>> 0;
}

const be32 = (v: number) => [(v >>> 24) & 255, (v >>> 16) & 255, (v >>> 8) & 255, v & 255];

function chunk(type: string, data: Uint8Array): number[] {
  const body = new Uint8Array(4 + data.length);
  for (let i = 0; i < 4; i++) body[i] = type.charCodeAt(i);
  body.set(data, 4);
  return [...be32(data.length), ...body, ...be32(crc32(body))];
}

/** zlib stream of stored blocks. */
function zlibStored(raw: Uint8Array): Uint8Array {
  const out: number[] = [0x78, 0x01];
  for (let at = 0; at < raw.length || at === 0; at += STORED_MAX) {
    const size = Math.min(STORED_MAX, raw.length - at);
    const last = at + size >= raw.length;
    out.push(last ? 1 : 0, size & 255, size >> 8, ~size & 255, (~size >> 8) & 255);
    for (let i = 0; i < size; i++) out.push(raw[at + i]);
    if (last) break;
  }
  out.push(...be32(adler32(raw)));
  return Uint8Array.from(out);
}

/** The PNG of a QR code for the text: `scale` pixels per module. Throws when the text is too long for a QR code. */
export function qrPng(text: string, scale = 8): { bytes: Uint8Array; size: number } {
  const matrix = encodeQr(text);
  const modules = matrix.size + 2 * QUIET_MODULES;
  const size = modules * scale;
  const raw = new Uint8Array((size + 1) * size);
  for (let y = 0; y < size; y++) {
    const row = y * (size + 1);
    raw[row] = 0;
    const my = Math.floor(y / scale) - QUIET_MODULES;
    for (let x = 0; x < size; x++) {
      const mx = Math.floor(x / scale) - QUIET_MODULES;
      raw[row + 1 + x] = matrix.isDark(my, mx) ? 0 : 255;
    }
  }
  return { bytes: greyPng(raw, size, size), size };
}

/** The PNG of an 8-bit grey image whose rows each start with a filter byte of 0 (raw is (width + 1) * height bytes). */
export function greyPng(raw: Uint8Array, width: number, height: number): Uint8Array {
  const header = Uint8Array.from([...be32(width), ...be32(height), 8, 0, 0, 0, 0]);
  return Uint8Array.from([
    ...PNG_SIGNATURE,
    ...chunk('IHDR', header),
    ...chunk('IDAT', zlibStored(raw)),
    ...chunk('IEND', new Uint8Array(0)),
  ]);
}
