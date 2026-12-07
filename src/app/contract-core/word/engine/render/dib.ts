/**
 * Device-independent bitmaps as stored in EMF and WMF records ([MS-WMF] 2.2.2.9, BitmapInfoHeader
 * 2.2.2.3 and BitmapCoreHeader 2.2.2.2). Decodes to top-down RGBA.
 */
export interface Bitmap {
  width: number;
  height: number;
  /** RGBA, top row first. */
  data: Uint8ClampedArray;
  /** True when the stored rows were top-down (negative height). */
  topDown: boolean;
}

const BI_RGB = 0;
const BI_RLE8 = 1;
const BI_RLE4 = 2;
const BI_BITFIELDS = 3;
const BI_ALPHABITFIELDS = 6;
/** The largest colour table an indexed bitmap (8 bits or fewer per pixel) can use. */
const MAX_PALETTE = 256;

interface Channel {
  mask: number;
  shift: number;
  max: number;
}

function channel(mask: number): Channel {
  mask >>>= 0;
  if (!mask) return { mask: 0, shift: 0, max: 1 };
  let shift = 0;
  while (!((mask >>> shift) & 1)) shift++;
  let bits = 0;
  while ((mask >>> (shift + bits)) & 1) bits++;
  return { mask, shift, max: 2 ** bits - 1 };
}

const take = (v: number, c: Channel) =>
  c.mask ? Math.round((((v & c.mask) >>> c.shift) * 255) / c.max) : 0;

/**
 * Reads a DIB. `info` is the offset of the header; `bits` the offset of the pixel data, or null
 * when the pixels follow the header and colour table (a packed DIB, as in WMF).
 */
export function readDib(
  view: DataView,
  info: number,
  bits: number | null,
  end = view.byteLength
): Bitmap | null {
  if (info + 12 > end) return null;
  const size = view.getUint32(info, true);
  const core = size === 12;
  let width: number;
  let rawHeight: number;
  let bpp: number;
  let compression = BI_RGB;
  let used = 0;
  if (core) {
    width = view.getUint16(info + 4, true);
    rawHeight = view.getInt16(info + 6, true);
    bpp = view.getUint16(info + 10, true);
  } else {
    if (size < 40 || info + 40 > end) return null;
    width = view.getInt32(info + 4, true);
    rawHeight = view.getInt32(info + 8, true);
    bpp = view.getUint16(info + 14, true);
    compression = view.getUint32(info + 16, true);
    used = view.getUint32(info + 32, true);
  }
  const height = Math.abs(rawHeight);
  const topDown = rawHeight < 0;
  if (width <= 0 || !height || width * height > 30_000_000 || width > 65_536 || height > 65_536)
    return null;
  if (![1, 4, 8, 16, 24, 32].includes(bpp)) return null;
  if (
    compression !== BI_RGB &&
    compression !== BI_RLE8 &&
    compression !== BI_RLE4 &&
    compression !== BI_BITFIELDS &&
    compression !== BI_ALPHABITFIELDS
  ) {
    return null;
  }

  let masks: Channel[] | null = null;
  let table = info + size;
  if (compression === BI_BITFIELDS || compression === BI_ALPHABITFIELDS) {
    const n = compression === BI_ALPHABITFIELDS ? 4 : 3;
    if (info + 40 + n * 4 > end) return null;
    masks = Array.from({ length: n }, (_, i) => channel(view.getUint32(info + 40 + i * 4, true)));
    if (size === 40) table += n * 4;
  } else if (bpp === 16) {
    masks = [channel(0x7c00), channel(0x03e0), channel(0x001f)];
  }
  const entry = core ? 3 : 4;
  const tableColours = bpp <= 8 ? used || 1 << bpp : 0;
  const colours = Math.min(tableColours, MAX_PALETTE);
  const palette = new Uint8Array(Math.max(colours, bpp <= 8 ? 1 << bpp : 0) * 3);
  for (let i = 0; i < colours && table + i * entry + 3 <= end; i++) {
    const o = table + i * entry;
    palette[i * 3] = view.getUint8(o + 2);
    palette[i * 3 + 1] = view.getUint8(o + 1);
    palette[i * 3 + 2] = view.getUint8(o);
  }
  const start = bits ?? table + tableColours * entry;
  const out = new Uint8ClampedArray(width * height * 4);
  const put = (x: number, row: number, r: number, g: number, b: number, a = 255) => {
    const y = topDown ? row : height - 1 - row;
    const o = (y * width + x) * 4;
    out[o] = r;
    out[o + 1] = g;
    out[o + 2] = b;
    out[o + 3] = a;
  };
  const indexed = (x: number, row: number, i: number) =>
    put(x, row, palette[i * 3] ?? 0, palette[i * 3 + 1] ?? 0, palette[i * 3 + 2] ?? 0);

  if (compression === BI_RLE8 || compression === BI_RLE4) {
    rle(view, start, end, width, height, compression === BI_RLE4, (x, row, i) =>
      indexed(x, row, i)
    );
    return { width, height, data: out, topDown };
  }

  const stride = ((width * bpp + 31) >>> 5) << 2;
  for (let row = 0; row < height; row++) {
    const line = start + row * stride;
    if (line + Math.ceil((width * bpp) / 8) > end) break;
    for (let x = 0; x < width; x++) {
      if (bpp <= 8) {
        const bit = x * bpp;
        const byte = view.getUint8(line + (bit >>> 3));
        const i = (byte >>> (8 - bpp - (bit & 7))) & ((1 << bpp) - 1);
        indexed(x, row, i);
      } else if (bpp === 24) {
        const o = line + x * 3;
        put(x, row, view.getUint8(o + 2), view.getUint8(o + 1), view.getUint8(o));
      } else if (bpp === 16) {
        const v = view.getUint16(line + x * 2, true);
        put(x, row, take(v, masks![0]), take(v, masks![1]), take(v, masks![2]));
      } else {
        const v = view.getUint32(line + x * 4, true);
        if (masks)
          put(
            x,
            row,
            take(v, masks[0]),
            take(v, masks[1]),
            take(v, masks[2]),
            masks[3]?.mask ? take(v, masks[3]) : 255
          );
        else put(x, row, (v >>> 16) & 255, (v >>> 8) & 255, v & 255);
      }
    }
  }
  return { width, height, data: out, topDown };
}

/** Run-length encoded 8 and 4 bit DIBs (bottom-up rows). */
function rle(
  view: DataView,
  start: number,
  end: number,
  width: number,
  height: number,
  four: boolean,
  put: (x: number, row: number, i: number) => void
) {
  let p = start;
  let x = 0;
  let y = 0;
  const emit = (i: number) => {
    if (x < width && y < height) put(x, y, i);
    x++;
  };
  while (p + 1 < end && y < height) {
    const count = view.getUint8(p);
    const value = view.getUint8(p + 1);
    p += 2;
    if (count > 0) {
      for (let k = 0; k < count; k++) emit(four ? (k & 1 ? value & 15 : value >>> 4) : value);
    } else if (value === 0) {
      x = 0;
      y++;
    } else if (value === 1) {
      break;
    } else if (value === 2) {
      if (p + 1 >= end) break;
      x += view.getUint8(p);
      y += view.getUint8(p + 1);
      p += 2;
    } else {
      const bytes = four ? Math.ceil(value / 2) : value;
      for (let k = 0; k < value && p + (four ? k >>> 1 : k) < end; k++) {
        const b = view.getUint8(p + (four ? k >>> 1 : k));
        emit(four ? (k & 1 ? b & 15 : b >>> 4) : b);
      }
      p += bytes + (bytes & 1);
    }
  }
}

/** The bitmap as a canvas, ready for drawImage or createPattern. */
export function bitmapCanvas(bmp: Bitmap): OffscreenCanvas {
  const canvas = new OffscreenCanvas(bmp.width, bmp.height);
  const ctx = canvas.getContext('2d')!;
  ctx.putImageData(
    new ImageData(bmp.data as Uint8ClampedArray<ArrayBuffer>, bmp.width, bmp.height),
    0,
    0
  );
  return canvas;
}
