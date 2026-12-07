/**
 * Baseline TIFF (TIFF 6.0): first image only. Strips or tiles; no compression, PackBits, LZW,
 * Deflate and CCITT Group 3/4; bilevel, greyscale, palette, RGB(A) and CMYK at 1–16 bits.
 */
import { decodeCcitt } from './ccitt';
import { CcittMode } from './ccitt.enum';

export interface Raster {
  width: number;
  height: number;
  data: Uint8ClampedArray;
}

const TYPE_SIZE = [0, 1, 1, 2, 4, 8, 1, 1, 2, 4, 8, 4, 8];

export function isTiff(b: Uint8Array): boolean {
  return (
    b.length > 8 &&
    ((b[0] === 0x49 && b[1] === 0x49 && b[2] === 42 && b[3] === 0) ||
      (b[0] === 0x4d && b[1] === 0x4d && b[2] === 0 && b[3] === 42))
  );
}

type Tags = Map<number, number[]>;

function readIfd(v: DataView, le: boolean): Tags {
  const tags: Tags = new Map();
  const at = v.getUint32(4, le);
  const count = v.getUint16(at, le);
  for (let i = 0; i < count; i++) {
    const e = at + 2 + i * 12;
    const tag = v.getUint16(e, le);
    const type = v.getUint16(e + 2, le);
    const n = v.getUint32(e + 4, le);
    const size = TYPE_SIZE[type] ?? 0;
    if (!size || n > 1e7) continue;
    const base = n * size <= 4 ? e + 8 : v.getUint32(e + 8, le);
    if (base + n * size > v.byteLength) continue;
    const values: number[] = [];
    for (let k = 0; k < n; k++) {
      const o = base + k * size;
      if (type === 3) values.push(v.getUint16(o, le));
      else if (type === 4) values.push(v.getUint32(o, le));
      else if (type === 8) values.push(v.getInt16(o, le));
      else if (type === 9) values.push(v.getInt32(o, le));
      else if (type === 5 || type === 10)
        values.push(v.getUint32(o, le) / (v.getUint32(o + 4, le) || 1));
      else if (type === 11) values.push(v.getFloat32(o, le));
      else if (type === 12) values.push(v.getFloat64(o, le));
      else values.push(v.getUint8(o));
    }
    tags.set(tag, values);
  }
  return tags;
}

function packBits(src: Uint8Array, expected: number): Uint8Array {
  const out = new Uint8Array(expected);
  let o = 0;
  for (let i = 0; i < src.length && o < expected; ) {
    const n = (src[i++] << 24) >> 24;
    if (n >= 0) {
      out.set(src.subarray(i, i + n + 1).subarray(0, expected - o), o);
      o += n + 1;
      i += n + 1;
    } else if (n !== -128) {
      out.fill(src[i++], o, Math.min(o - n + 1, expected));
      o -= n - 1;
    }
  }
  return out;
}

/** TIFF LZW: MSB-first codes of 9–12 bits with the early width change. */
function lzw(src: Uint8Array, expected: number): Uint8Array {
  const out = new Uint8Array(expected);
  const prefix = new Int16Array(4096);
  const suffix = new Uint8Array(4096);
  const first = new Uint8Array(4096);
  const length = new Uint16Array(4096);
  for (let i = 0; i < 256; i++) {
    suffix[i] = first[i] = i;
    length[i] = 1;
    prefix[i] = -1;
  }
  let pos = 0;
  let bit = 0;
  let width = 9;
  let next = 258;
  let prev = -1;
  const total = src.length * 8;
  const write = (code: number) => {
    const len = length[code];
    let o = pos + len - 1;
    for (let c = code; c >= 0 && o >= pos; c = prefix[c], o--) if (o < expected) out[o] = suffix[c];
    pos += len;
  };
  while (bit + width <= total && pos < expected) {
    let code = 0;
    for (let k = 0; k < width; k++, bit++)
      code = (code << 1) | ((src[bit >> 3] >> (7 - (bit & 7))) & 1);
    if (code === 257) break;
    if (code === 256) {
      width = 9;
      next = 258;
      prev = -1;
      continue;
    }
    if (prev < 0) {
      if (code > 255) break;
      write(code);
      prev = code;
      continue;
    }
    if (code < next) {
      write(code);
      if (next < 4096) {
        prefix[next] = prev;
        suffix[next] = first[code];
        first[next] = first[prev];
        length[next] = length[prev] + 1;
        next++;
      }
    } else if (code === next && next < 4096) {
      prefix[next] = prev;
      suffix[next] = first[prev];
      first[next] = first[prev];
      length[next] = length[prev] + 1;
      next++;
      write(code);
    } else break;
    prev = code;
    if (next >= (1 << width) - 1 && width < 12) width++;
  }
  return out;
}

/** Largest picture decoded, in pixels, and longest side of a strip or tile. */
const MAX_PIXELS = 30_000_000;
const MAX_SIDE = 65_536;

/** Inflates a Deflate strip, stopping at `limit` bytes so a crafted strip cannot exhaust memory. */
async function inflate(src: Uint8Array, limit: number): Promise<Uint8Array> {
  const reader = new Blob([src as Uint8Array<ArrayBuffer>])
    .stream()
    .pipeThrough(new DecompressionStream('deflate'))
    .getReader();
  const out = new Uint8Array(limit);
  let at = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    const n = Math.min(value.length, limit - at);
    out.set(value.subarray(0, n), at);
    at += n;
    if (at >= limit) {
      await reader.cancel();
      break;
    }
  }
  return out.subarray(0, at);
}

export async function decodeTiff(bytes: Uint8Array): Promise<Raster | null> {
  if (!isTiff(bytes)) return null;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const le = bytes[0] === 0x49;
  let tags: ReturnType<typeof readIfd>;
  try {
    tags = readIfd(v, le);
  } catch (err) {
    if (err instanceof RangeError) return null;
    throw err;
  }
  const one = (t: number, d: number) => tags.get(t)?.[0] ?? d;
  const width = one(256, 0);
  const height = one(257, 0);
  if (!width || !height || width * height > MAX_PIXELS) return null;
  const spp = one(277, 1);
  if (spp < 1 || spp > 8) return null;
  const bps = tags.get(258)?.[0] ?? 1;
  const compression = one(259, 1);
  const photometric = one(262, spp >= 3 ? 2 : 1);
  const planar = one(284, 1);
  const predictor = one(317, 1);
  const fillOrder = one(266, 1);
  const extra = tags.get(338) ?? [];
  if (planar !== 1 && spp > 1) return null;
  if (![1, 2, 4, 8, 16].includes(bps) || ![1, 2, 3, 4, 5, 8, 32773, 32946].includes(compression))
    return null;

  const tiled = tags.has(322);
  const tileW = tiled ? one(322, width) : width;
  const tileH = tiled ? one(323, height) : Math.min(one(278, height), height);
  const offsets = tags.get(tiled ? 324 : 273) ?? [];
  const counts = tags.get(tiled ? 325 : 279) ?? [];
  // Crafted tile sizes would allocate huge strip buffers.
  if (
    !(tileW > 0 && tileH > 0) ||
    tileW > MAX_SIDE ||
    tileH > MAX_SIDE ||
    tileW * tileH > MAX_PIXELS
  )
    return null;
  const across = Math.ceil(width / tileW);
  const rowBytes = Math.ceil((tileW * spp * bps) / 8);
  const samples = new Uint16Array(width * height * spp);

  for (let c = 0; c < offsets.length; c++) {
    const tx = tiled ? (c % across) * tileW : 0;
    const ty = tiled ? Math.floor(c / across) * tileH : c * tileH;
    if (ty >= height) break;
    const rows = tiled ? tileH : Math.min(tileH, height - ty);
    let src = bytes.subarray(offsets[c], offsets[c] + (counts[c] ?? bytes.length - offsets[c]));
    const expected = rowBytes * rows;
    if (fillOrder === 2) src = src.map(b => reverse(b));
    let raw: Uint8Array;
    if (compression === 1) raw = predictor === 2 ? src.slice() : src;
    else if (compression === 32773) raw = packBits(src, expected);
    else if (compression === 5) raw = lzw(src, expected);
    else if (compression === 8 || compression === 32946) raw = await inflate(src, expected);
    else {
      const t4 = one(292, 0);
      raw = decodeCcitt(
        src,
        tileW,
        rows,
        compression === 4
          ? CcittMode.G4
          : compression === 2
            ? CcittMode.Mh
            : t4 & 1
              ? CcittMode.G32d
              : CcittMode.G31d,
        one(262, 0) === 1
      );
    }
    if (predictor === 2) undoPredictor(raw, tileW, rows, spp, bps, rowBytes, le);
    for (let y = 0; y < rows && ty + y < height; y++) {
      for (let x = 0; x < tileW && tx + x < width; x++) {
        for (let s = 0; s < spp; s++) {
          const i = x * spp + s;
          let val: number;
          if (bps === 16) {
            const o = y * rowBytes + i * 2;
            val = le ? raw[o] | (raw[o + 1] << 8) : (raw[o] << 8) | raw[o + 1];
            val >>= 8;
          } else if (bps === 8) val = raw[y * rowBytes + i];
          else {
            const b = i * bps;
            val = (raw[y * rowBytes + (b >> 3)] >> (8 - bps - (b & 7))) & ((1 << bps) - 1);
          }
          samples[((ty + y) * width + tx + x) * spp + s] = val;
        }
      }
    }
  }

  const out = new Uint8ClampedArray(width * height * 4);
  const max = bps === 16 ? 255 : (1 << bps) - 1;
  const map = tags.get(320);
  const third = map ? map.length / 3 : 0;
  const alpha =
    spp > (photometric === 5 ? 4 : photometric === 2 ? 3 : 1) && extra.length
      ? photometric === 5
        ? 4
        : photometric === 2
          ? 3
          : 1
      : -1;
  for (let i = 0; i < width * height; i++) {
    const s = i * spp;
    const o = i * 4;
    let r: number;
    let g: number;
    let b: number;
    if (photometric === 2) {
      [r, g, b] = [samples[s], samples[s + 1], samples[s + 2]].map(x => (x * 255) / max);
    } else if (photometric === 3 && map) {
      const k = samples[s];
      [r, g, b] = [map[k] >> 8, map[third + k] >> 8, map[2 * third + k] >> 8];
    } else if (photometric === 5 && spp >= 4) {
      const [c, m, y, k] = [samples[s], samples[s + 1], samples[s + 2], samples[s + 3]].map(
        x => x / max
      );
      [r, g, b] = [255 * (1 - c) * (1 - k), 255 * (1 - m) * (1 - k), 255 * (1 - y) * (1 - k)];
    } else {
      const grey = (samples[s] * 255) / max;
      r = g = b = photometric === 0 ? 255 - grey : grey;
    }
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = alpha >= 0 ? (samples[s + alpha] * 255) / max : 255;
  }
  return { width, height, data: out };
}

function reverse(b: number): number {
  b = ((b & 0xf0) >> 4) | ((b & 0x0f) << 4);
  b = ((b & 0xcc) >> 2) | ((b & 0x33) << 2);
  return ((b & 0xaa) >> 1) | ((b & 0x55) << 1);
}

/** Horizontal differencing (Predictor 2) for 8 and 16 bit samples. */
function undoPredictor(
  raw: Uint8Array,
  w: number,
  rows: number,
  spp: number,
  bps: number,
  rowBytes: number,
  le: boolean
) {
  for (let y = 0; y < rows; y++) {
    const base = y * rowBytes;
    if (bps === 8) {
      for (let i = spp; i < w * spp; i++)
        raw[base + i] = (raw[base + i] + raw[base + i - spp]) & 255;
    } else if (bps === 16) {
      const get = (i: number) =>
        le
          ? raw[base + i * 2] | (raw[base + i * 2 + 1] << 8)
          : (raw[base + i * 2] << 8) | raw[base + i * 2 + 1];
      const set = (i: number, val: number) => {
        const [a, b] = le ? [val & 255, val >> 8] : [val >> 8, val & 255];
        raw[base + i * 2] = a;
        raw[base + i * 2 + 1] = b;
      };
      for (let i = spp; i < w * spp; i++) set(i, (get(i) + get(i - spp)) & 0xffff);
    }
  }
}
